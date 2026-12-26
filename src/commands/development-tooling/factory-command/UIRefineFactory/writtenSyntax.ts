import { parse } from 'svelte/compiler';
import type { ParsedPart, SyntaxNode } from './writtenParts.types';

const isNode = (value: unknown): value is SyntaxNode =>
	typeof value === 'object' &&
	value !== null &&
	typeof (value as SyntaxNode).type === 'string' &&
	// A fragment has no position of its own.
	(typeof (value as SyntaxNode).start === 'number' || (value as SyntaxNode).type === 'Fragment');

function entryNodes([key, value]: [string, unknown]): SyntaxNode[] {
	if (key === 'parent' || key === 'loc' || key === 'metadata') return [];
	if (Array.isArray(value)) return value.filter(isNode);
	return isNode(value) ? [value] : [];
}

export function childNodes(node: SyntaxNode): SyntaxNode[] {
	return Object.entries(node).flatMap(entryNodes);
}

export function walk(node: SyntaxNode, visit: (node: SyntaxNode) => boolean | void) {
	if (visit(node) === false) return;
	for (const child of childNodes(node)) walk(child, visit);
}

/** Names bound by a pattern such as `{ a, b: c = 1 }`. */
export function boundNames(pattern: SyntaxNode): string[] {
	if (pattern.type === 'Identifier') return [String(pattern.name)];
	if (pattern.type === 'Property') return boundNames(pattern.value as SyntaxNode);
	if (pattern.type === 'AssignmentPattern') return boundNames(pattern.left as SyntaxNode);
	if (pattern.type === 'RestElement') return boundNames(pattern.argument as SyntaxNode);
	return ['ObjectPattern', 'ArrayPattern'].includes(pattern.type)
		? childNodes(pattern)
				.filter((child) => child.type !== 'TSTypeAnnotation')
				.flatMap(boundNames)
		: [];
}

export const isPropsCall = (node: unknown) =>
	isNode(node) &&
	node.type === 'CallExpression' &&
	(node.callee as SyntaxNode).type === 'Identifier' &&
	(node.callee as SyntaxNode).name === '$props';

const blocks = new Set(['IfBlock', 'EachBlock', 'KeyBlock', 'AwaitBlock', 'SnippetBlock']);
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The head of a block, `{#if x}`, without what it draws. */
function blockHead(source: string, node: SyntaxNode) {
	const parts = childNodes(node).filter((child) => child.type !== 'Fragment');
	return (
		node.type + ' ' + parts.map((child) => tidy(source.slice(child.start, child.end))).join(' | ')
	);
}

type PieceAdder = (text: string, piece: SyntaxNode, within: string[], inHandler?: boolean) => void;
type VisitContext = {
	source: string;
	add: PieceAdder;
	visit: (child: SyntaxNode, path: string[]) => void;
};

function visitBlock(node: SyntaxNode, within: string[], { source, add, visit }: VisitContext) {
	const head = blockHead(source, node);
	add(head, node, within);
	for (const [key, value] of Object.entries(node))
		if (isNode(value) && value.type === 'Fragment')
			for (const child of childNodes(value)) visit(child, [...within, `${key} of ${head}`]);
}

function visitElement(node: SyntaxNode, within: string[], { source, add, visit }: VisitContext) {
	add('element ' + String(node.name), node, within);
	for (const attribute of (node.attributes as SyntaxNode[]) ?? []) {
		const text = `${String(node.name)} ${source.slice(attribute.start, attribute.end)}`;
		add(text, attribute, within, /^on[a-z]+$/.test(String(attribute.name ?? '')));
	}
	for (const child of childNodes(node.fragment as SyntaxNode)) visit(child, within);
}

/** Every piece of the markup, with the blocks and elements it sits in. */
function markupPieces(source: string, start: SyntaxNode): ParsedPart['pieces'] {
	const pieces: ParsedPart['pieces'] = [];
	const add: PieceAdder = (text, piece, within, inHandler = false) =>
		pieces.push({ text: tidy(text), node: piece, inHandler, within });
	const visit = (node: SyntaxNode, within: string[]) => {
		const ctx = { source, add, visit };
		if (node.type === 'Comment') return;
		if (node.type === 'Text') {
			if (String(node.data).trim()) add('text ' + String(node.data), node, within);
			return;
		}
		if (blocks.has(node.type)) {
			visitBlock(node, within, ctx);
			return;
		}
		if (typeof node.name === 'string' && isNode(node.fragment)) {
			visitElement(node, within, ctx);
			return;
		}
		if (/Tag$/.test(node.type)) {
			add(node.type + ' ' + source.slice(node.start, node.end), node, within);
			return;
		}
		for (const child of childNodes(node)) visit(child, within);
	};
	visit(start, []);
	return pieces;
}

function scriptPieces(source: string, program: SyntaxNode) {
	const pieces: ParsedPart['pieces'] = [];
	const props: string[] = [];
	const locals: string[] = [];
	const add = (kind: string, node: SyntaxNode) =>
		pieces.push({
			text: tidy(kind + source.slice(node.start, node.end)).replace(/[,;]$/, ''),
			node,
			inHandler: false,
			within: []
		});
	for (const statement of program.body as SyntaxNode[]) {
		const declared = (statement.declarations as SyntaxNode[] | undefined) ?? [];
		if (declared.some((entry) => isPropsCall(entry.init))) {
			const pattern = declared[0].id as SyntaxNode;
			props.push(...boundNames(pattern));
			for (const child of childNodes(pattern)) {
				if (child.type !== 'TSTypeAnnotation') add('prop ', child);
				else
					walk(child, (type) => {
						if (type.type === 'TSPropertySignature' || type.type === 'TSTypeReference') {
							add('prop type ', type);
							return false;
						}
						return undefined;
					});
			}
			continue;
		}
		if (statement.type === 'ImportDeclaration')
			for (const entry of statement.specifiers as SyntaxNode[])
				locals.push(...boundNames(entry.local as SyntaxNode));
		for (const entry of declared) locals.push(...boundNames(entry.id as SyntaxNode));
		if (isNode(statement.id)) locals.push(...boundNames(statement.id));
		add('script ', statement);
	}
	return { pieces, props, locals };
}

/** Read a component as a list of pieces, so nothing can go missing inside a comment. */
export function parsePart(source: string): ParsedPart {
	const root = parse(source, { modern: true }) as unknown as Record<string, SyntaxNode | null>;
	const script = root.instance
		? scriptPieces(source, root.instance.content as SyntaxNode)
		: { pieces: [], props: [], locals: [] };
	const outer = [root.module, root.options].filter(isNode).map((node) => ({
		text: node.type + ' ' + tidy(source.slice(node.start, node.end)),
		node: { ...node, type: 'Outer' },
		inHandler: false,
		within: []
	}));
	const rules = ((root.css as unknown as { children?: SyntaxNode[] } | null)?.children ?? []).map(
		(node) => ({
			text: 'style ' + tidy(source.slice(node.start, node.end)),
			node: { ...node, type: 'StyleRule' },
			inHandler: false,
			within: []
		})
	);
	const markup = markupPieces(source, root.fragment!);
	return { source, ...script, pieces: [...script.pieces, ...outer, ...rules, ...markup] };
}

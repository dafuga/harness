import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'svelte/compiler';
import ts from 'typescript';
import type { PartProp, PartSource, PropKind } from './partProps.types';

const depthLimit = 5;
/** The app's import names, as in the packages' svelte.config.js. */
const aliases: Record<string, string> = {
	$reports: 'packages/reports/src',
	$desktop: 'packages/desktop/src',
	$shared: 'packages/reports/src/components'
};
const options: ts.CompilerOptions = {
	strict: true,
	noEmit: true,
	skipLibCheck: true,
	target: ts.ScriptTarget.ESNext,
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler,
	allowImportingTsExtensions: true,
	types: []
};

/** The TypeScript of a component, at its own address so relative imports resolve. */
const scriptOf = (source: string) =>
	[...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]).join('\n');
const address = (file: string) => file + '.ts';

function program(root: string, files: string[]) {
	const entries = Object.entries(aliases);
	const paths = Object.fromEntries(
		entries.map(([name, at]) => [name + '/*', [join(root, at, '*')]])
	);
	const settings = { ...options, paths };
	const host = ts.createCompilerHost(settings);
	const component = (path: string) => (path.endsWith('.svelte.ts') ? path.slice(0, -3) : undefined);
	const { fileExists, readFile, getSourceFile } = host;
	const isComponent = (path: string) => {
		const file = component(path);
		return !!file && !fileExists(path) && fileExists(file);
	};
	const read = (path: string) =>
		isComponent(path) ? scriptOf(readFileSync(component(path)!, 'utf8')) : readFile(path);
	return ts.createProgram(files.map(address), settings, {
		...host,
		fileExists: (path) => isComponent(path) || fileExists(path),
		readFile: read,
		getSourceFile: (path, target, ...rest) =>
			isComponent(path)
				? ts.createSourceFile(path, read(path) ?? '', target, true)
				: getSourceFile(path, target, ...rest)
	});
}

/** The declared type of `let { … }: Props = $props()`. */
function propsType(source: ts.SourceFile, checker: ts.TypeChecker): ts.Type | undefined {
	let found: ts.Type | undefined;
	const visit = (node: ts.Node) => {
		const isProps =
			ts.isVariableDeclaration(node) &&
			node.initializer?.getText(source).replace(/<[\s\S]*>/, '') === '$props()';
		if (isProps && node.type) found = checker.getTypeFromTypeNode(node.type);
		if (!found) ts.forEachChild(node, visit);
	};
	visit(source);
	return found;
}

const has = (type: ts.Type, flag: ts.TypeFlags) => (type.flags & flag) !== 0;
const nothing = ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void;

function primitive(type: ts.Type): PropKind | undefined {
	if (has(type, ts.TypeFlags.StringLike)) return 'text';
	if (has(type, ts.TypeFlags.NumberLike)) return 'number';
	return has(type, ts.TypeFlags.BooleanLike) ? 'flag' : undefined;
}

type Shape = Omit<PartProp, 'name' | 'required'>;

/** Browser elements, dates and other library values are no test data. */
function isLibrary(type: ts.Type) {
	const files = (type.symbol?.declarations ?? []).map((node) => node.getSourceFile());
	return files.length > 0 && files.every((file) => /\/node_modules\//.test(file.fileName));
}

class PropReader {
	private readonly known = new Map<string, PartProp[]>();

	constructor(
		private readonly checker: ts.TypeChecker,
		private readonly at: ts.Node
	) {}

	fields(types: ts.Type[], depth: number): PartProp[] {
		const key = [depth, ...types.map((type) => (type as ts.Type & { id: number }).id)].join();
		const fields = this.known.get(key) ?? this.readFields(types, depth);
		this.known.set(key, fields);
		return fields;
	}

	/** Every field of the types together; one that some of them lack is optional. */
	private readFields(types: ts.Type[], depth: number): PartProp[] {
		const names = new Set(
			types.flatMap((type) => this.checker.getPropertiesOfType(type).map((prop) => prop.name))
		);
		return [...names].flatMap((name) => {
			const own = types.flatMap((type) => this.checker.getPropertyOfType(type, name) ?? []);
			const kinds = own.map((prop) => this.checker.getTypeOfSymbolAtLocation(prop, this.at));
			const optional =
				own.length < types.length ||
				own.some((prop) => (prop.flags & ts.SymbolFlags.Optional) !== 0) ||
				kinds.some((type) => this.parts(type).some((part) => has(part, nothing)));
			const shape = this.shape(kinds, depth);
			return shape ? [{ name, required: !optional, ...shape }] : [];
		});
	}

	private parts(type: ts.Type): ts.Type[] {
		return type.isUnion() ? type.types : [type];
	}

	/** Undefined for a value plain data cannot hold: it can only be left out. */
	private shape(types: ts.Type[], depth: number): Shape | undefined {
		const parts = types.flatMap((type) => this.parts(type)).filter((type) => !has(type, nothing));
		if (!parts.length || depth > depthLimit) return undefined;
		if (parts.every((type) => type.aliasSymbol?.name === 'Snippet' || this.isSnippet(type)))
			return { kind: 'content' };
		if (parts.every((type) => type.getCallSignatures().length)) return { kind: 'action' };
		const simple = parts.map(primitive);
		if (simple.every(Boolean)) return this.simple(parts, new Set(simple as PropKind[]));
		if (simple.some(Boolean)) return undefined;
		if (parts.every((type) => this.checker.isArrayType(type))) return this.list(parts, depth);
		const plain = ts.TypeFlags.Object | ts.TypeFlags.Intersection;
		if (!parts.every((type) => has(type, plain) && !isLibrary(type))) return undefined;
		return { kind: 'object', fields: this.fields(parts, depth + 1) };
	}

	private isSnippet(type: ts.Type) {
		return type.symbol?.name === 'Snippet';
	}

	private simple(parts: ts.Type[], kinds: Set<PropKind>): Shape {
		if (kinds.size > 1) return { kind: 'mixed' };
		const [kind] = kinds;
		const choices = parts.flatMap((type) => (type.isStringLiteral() ? [type.value] : []));
		return choices.length === parts.length ? { kind: kind, choices } : { kind: kind };
	}

	private list(parts: ts.Type[], depth: number): Shape | undefined {
		const rows = parts.flatMap((type) => this.checker.getTypeArguments(type as ts.TypeReference));
		const row = this.shape(rows, depth + 1);
		if (row?.kind === 'text') return { ...row, kind: 'texts' };
		return row?.kind === 'object' ? { kind: 'list', fields: row.fields } : undefined;
	}
}

function importedFile(root: string, file: string, from: string): string | undefined {
	if (!from.endsWith('.svelte')) return undefined;
	if (from.startsWith('.')) return resolve(dirname(file), from);
	const [name, ...rest] = from.split('/');
	return aliases[name] && join(root, aliases[name], ...rest);
}

type MarkupNode = Record<string, unknown>;
const shownAttribute = /^(?:aria-label|title|alt|label|text)$/;

function writtenText(node: MarkupNode | null): string {
	if (node?.type === 'TemplateElement') return String((node.value as MarkupNode).cooked ?? '');
	const value = node?.type === 'Text' ? node.data : node?.type === 'Literal' && node.value;
	return typeof value === 'string' ? value : '';
}

/** Texts written in the component and in the components it draws. */
function fixedTexts(root: string, file: string, seen = new Set<string>()): Set<string> {
	const texts = new Set<string>();
	if (seen.has(file) || !existsSync(file)) return texts;
	seen.add(file);
	const tree = parse(readFileSync(file, 'utf8'), { modern: true, filename: file });
	JSON.stringify([tree.fragment, tree.instance], (_key, node: MarkupNode | null) => {
		if (node?.type === 'Attribute' && !shownAttribute.test(String(node.name))) return undefined;
		if (node?.type === 'ImportDeclaration') {
			const child = importedFile(root, file, String((node.source as { value: unknown }).value));
			if (child) for (const text of fixedTexts(root, child, seen)) texts.add(text);
			return undefined;
		}
		const text = writtenText(node).replace(/\s+/g, ' ').trim();
		if (/\p{L}/u.test(text)) texts.add(text);
		return node;
	});
	return texts;
}

/** What each component accepts and always shows, read from its own source. */
export function readPartSources(
	root: string,
	files: { part: string; file: string }[]
): PartSource[] {
	const built = program(
		root,
		files.map(({ file }) => file)
	);
	const checker = built.getTypeChecker();
	return files.map(({ part, file }) => {
		const source = built.getSourceFile(address(file));
		if (!source) throw Error(`The source of ${part} cannot be read`);
		const type = propsType(source, checker);
		const props = type ? new PropReader(checker, source).fields([type], 0) : [];
		const fixed = [...fixedTexts(root, file)].sort();
		const sha256 = createHash('sha256')
			.update(JSON.stringify([props, fixed]))
			.digest('hex');
		return { part, sha256, props, fixedTexts: fixed };
	});
}

import ts from 'typescript';
import { z } from 'zod';
import {
	propsDeclaration,
	propsType
} from '../../../services/development-tooling/source-index-service/componentSyntax';
import { uiInstance, uiProps } from './factoryUiProps';
import { frame, reviewedProps } from './factoryUiReviewedProps';
import { sanitizeSamplePersonNames } from './uiWiringStateFixturesValue';

const snippet = z.strictObject({ snippetText: z.string().regex(/\S/) });
const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);

function failMount(reason: string): never {
	throw Object.assign(new Error(reason), { code: 'PART_REVIEW_FAILED' });
}

function escapeText(value: string) {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

function hasChild(fields: ReturnType<typeof uiProps>) {
	return fields.some((f) => f.name === 'children' && f.type === 'Snippet' && !f.optional);
}

function isSnippet(value: unknown) {
	return value && typeof value === 'object' && 'snippetText' in value;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

function assertNoForbiddenKeys(value: unknown, depth = 0): void {
	if (depth > 32) failMount('Visual fixture prop exceeds maximum nesting depth');
	if (Array.isArray(value)) {
		for (const item of value) assertNoForbiddenKeys(item, depth + 1);
		return;
	}
	if (!isPlainObject(value)) return;
	for (const key of Object.keys(value)) {
		if (forbiddenKeys.has(key)) failMount('Unsafe visual fixture prop key');
		assertNoForbiddenKeys(value[key], depth + 1);
	}
}

function splitTopLevelUnion(type: string): string[] {
	const parts: string[] = [];
	let braceDepth = 0;
	let parenDepth = 0;
	let start = 0;
	for (let i = 0; i < type.length; i++) {
		const ch = type[i];
		if (ch === '{') braceDepth++;
		else if (ch === '}') braceDepth--;
		else if (ch === '(') parenDepth++;
		else if (ch === ')') parenDepth--;
		else if (braceDepth === 0 && parenDepth === 0 && type.slice(i, i + 3) === ' | ') {
			parts.push(type.slice(start, i));
			start = i + 3;
			i += 2;
		}
	}
	parts.push(type.slice(start));
	return parts;
}

export function matchesFieldType(type: string, value: unknown): boolean {
	if (type.includes('=>') || type === 'void' || type === 'undefined') return false;
	const union = splitTopLevelUnion(type);
	if (union.length > 1) return union.some((part) => matchesFieldType(part, value));
	if (type === 'unknown' || type === 'any') return true;
	if (type === 'string') return typeof value === 'string';
	if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
	if (type === 'boolean') return typeof value === 'boolean';
	if (type === 'null') return value === null;
	if (type === 'true' || type === 'false') return value === (type === 'true');
	if (type.startsWith('"') && type.endsWith('"'))
		return typeof value === 'string' && JSON.stringify(value) === type;
	if (/^-?\d+(?:\.\d+)?$/.test(type)) return typeof value === 'number' && String(value) === type;
	if (type.endsWith('[]'))
		return Array.isArray(value) && value.every((item) => matchesFieldType(type.slice(0, -2), item));
	if (type.startsWith('{') && type.endsWith('}')) return isPlainObject(value);
	return value !== null && value !== undefined;
}

function importedTypePropNames(source: string): ReturnType<typeof uiProps> | undefined {
	const file = uiInstance(source);
	if (!file) return undefined;
	const node = propsDeclaration(file);
	if (!node || !ts.isObjectBindingPattern(node.name)) return undefined;
	const typeNode = propsType(node);
	if (!typeNode || !ts.isTypeReferenceNode(typeNode) || !ts.isIdentifier(typeNode.typeName))
		return undefined;
	const typeName = typeNode.typeName.text;
	const imported = file.statements.some((stmt) => {
		if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) return false;
		const spec = stmt.moduleSpecifier.text;
		if (!/^\.\/[\w.-]+\.types(?:\.ts)?$/.test(spec)) return false;
		const named = stmt.importClause?.namedBindings;
		if (!named || !ts.isNamedImports(named)) return false;
		return named.elements.some((el) => el.name.text === typeName);
	});
	if (!imported) return undefined;
	const result: ReturnType<typeof uiProps> = [];
	for (const entry of node.name.elements) {
		if (entry.dotDotDotToken) return undefined;
		const keyNode = entry.propertyName ?? entry.name;
		if (!ts.isIdentifier(keyNode)) return undefined;
		const allowsNull = entry.initializer?.kind === ts.SyntaxKind.NullKeyword;
		result.push({ name: keyNode.text, type: allowsNull ? 'unknown | null' : 'unknown', optional: true });
	}
	return result.length ? result : undefined;
}

export function resolveMountFields(
	target: string,
	source: string,
	resolvedFields?: ReturnType<typeof uiProps>
): ReturnType<typeof uiProps> {
	const reviewed = reviewedProps(target, source);
	if (reviewed) return reviewed;
	if (resolvedFields) return resolvedFields;
	try {
		return uiProps(source);
	} catch (error) {
		const fallback = importedTypePropNames(source);
		if (fallback) return fallback;
		throw error;
	}
}

export function mountData(
	target: string,
	source: string,
	selected: unknown,
	resolvedFields?: ReturnType<typeof uiProps>,
	stateLabel = 'default',
	skipShellPathnameDefault = false
) {
	assertNoForbiddenKeys(selected);
	const parsed = z.record(z.string(), z.json()).safeParse(selected);
	if (!parsed.success) failMount('Invalid visual fixture props');
	const props = parsed.data;
	const fields = resolveMountFields(target, source, resolvedFields);
	const snippets: string[] = [];
	for (const [name, value] of Object.entries(props)) {
		const field = fields.find((f) => f.name === name);
		if (!field || forbiddenKeys.has(name)) failMount('Undeclared visual fixture prop');
		if (field.type === 'Snippet') {
			if (!field.optional) failMount('Required snippet prop cannot be mocked');
			const parsedSnippet = snippet.safeParse(value);
			if (!parsedSnippet.success) failMount('Invalid snippet visual fixture prop');
			props[name] = escapeText(parsedSnippet.data.snippetText);
			snippets.push(name);
		} else if (isSnippet(value) || !matchesFieldType(field.type, value)) {
			const received = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
			failMount(
				`Visual fixture prop type mismatch (state="${stateLabel}", prop="${name}", expected="${field.type}", received="${received}")`
			);
		}
	}
	for (const field of fields) {
		if (target === frame && field.name === 'children') continue;
		if (!field.optional && field.type !== 'Snippet' && !Object.hasOwn(props, field.name)) {
			failMount('Missing required visual fixture prop');
		}
	}
	if (target === frame) {
		if (!hasChild(fields)) failMount('Missing HubFrame children snippet');
		props.children = 'Child content';
		snippets.push('children');
	} else if (
		!Object.hasOwn(props, 'children') &&
		fields.some(
			(f) =>
				f.name === 'children' &&
				(f.type === 'Snippet' ||
					/\bSnippet\b/.test(f.type) ||
					((target.endsWith('Frame.svelte') || target.endsWith('Shell.svelte')) && f.type === 'unknown'))
		)
	) {
		props.children = 'Page content';
		snippets.push('children');
	}
	if (
		!skipShellPathnameDefault &&
		target.endsWith('Shell.svelte') &&
		fields.some((f) => f.name === 'pathname') &&
		!Object.hasOwn(props, 'pathname')
	) {
		props.pathname = '/home';
	}
	return { props: sanitizeSamplePersonNames(props), snippets };
}

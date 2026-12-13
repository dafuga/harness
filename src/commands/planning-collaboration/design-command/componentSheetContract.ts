import ts from 'typescript';
import { parse } from 'svelte/compiler';
import { ExpectedCliError } from '../../../core/errors';
import { uiProps } from '../../development-tooling/factory-command/factoryUiProps';
import type { ComponentContract, SheetProp } from './componentSheet.types';
export { deriveComponentStates } from './componentSheetStates';

function fail(path: string, reason: string): never {
	throw new ExpectedCliError(`component-sheet: ${path}: ${reason}`);
}

const literalTokens: Partial<Record<ts.SyntaxKind, unknown>> = {
	[ts.SyntaxKind.TrueKeyword]: true,
	[ts.SyntaxKind.FalseKeyword]: false,
	[ts.SyntaxKind.NullKeyword]: null
};

function decodeObjectLiteral(
	node: ts.ObjectLiteralExpression,
	path: string
): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const property of node.properties) {
		if (!ts.isPropertyAssignment(property)) fail(path, 'module example is not a plain literal.');
		const key =
			ts.isIdentifier(property.name) ||
			ts.isStringLiteralLike(property.name) ||
			ts.isNumericLiteral(property.name)
				? property.name.text
				: property.name.getText();
		out[key] = decodeLiteral(property.initializer, path);
	}
	return out;
}

function decodeLiteral(node: ts.Node, path: string): unknown {
	if (ts.isStringLiteralLike(node)) return node.text;
	if (ts.isNumericLiteral(node)) return Number(node.text);
	if (node.kind in literalTokens) return literalTokens[node.kind];
	if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken)
		{
			const number = decodeLiteral(node.operand, path);
			return typeof number === 'number' ? -number : fail(path, 'Expected a negative number.');
		}
	if (ts.isArrayLiteralExpression(node)) return node.elements.map((el) => decodeLiteral(el, path));
	if (ts.isObjectLiteralExpression(node)) return decodeObjectLiteral(node, path);
	return fail(path, `module example holds a non-literal (${node.getText().slice(0, 60)}).`);
}

function scriptBody(source: string, moduleScript: boolean): string | null {
	const tag = moduleScript
		? /<script\s+module[^>]*>([\s\S]*?)<\/script>/
		: /<script(?![^>]*\bmodule\b)[^>]*>([\s\S]*?)<\/script>/;
	return tag.exec(source)?.[1] ?? null;
}

/** The decoded module `example` export, or null when the component declares none. */
export function decodeComponentExample(
	source: string,
	path: string
): Record<string, unknown> | null {
	const body = scriptBody(source, true);
	if (!body) return null;
	const file = ts.createSourceFile(
		'module.ts',
		body,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TS
	);
	for (const statement of file.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		for (const declaration of statement.declarationList.declarations) {
			if (declaration.name.getText() !== 'example' || !declaration.initializer) continue;
			if (!ts.isObjectLiteralExpression(declaration.initializer))
				fail(path, 'module example is not an object literal.');
			return decodeLiteral(declaration.initializer, path) as Record<string, unknown>;
		}
	}
	return null;
}

function propDefaults(source: string): Map<string, string> {
	const defaults = new Map<string, string>();
	const body = scriptBody(source, false);
	if (!body) return defaults;
	const file = ts.createSourceFile(
		'instance.ts',
		body,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TS
	);
	const visit = (node: ts.Node): void => {
		if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name)) {
			const init = node.initializer?.getText() ?? '';
			if (init.includes('$props')) {
				for (const element of node.name.elements) {
					if (element.initializer && ts.isIdentifier(element.name))
						defaults.set(element.name.text, element.initializer.getText());
				}
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(file);
	return defaults;
}

function propKind(type: string): SheetProp['kind'] {
	if (type === 'Snippet') return 'snippet';
	if (type.includes('=>')) return 'callback';
	return 'value';
}

function declaredUid(source: string): string | null {
	return /@harness-uid\s+(\S+)/.exec(source)?.[1] ?? null;
}

function declaredTier(source: string): string | null {
	return /@harness-tier\s+(\w+)/.exec(source)?.[1] ?? null;
}

function composedNames(source: string): string[] {
	const names = new Set<string>();
	const parsed = parse(source, { modern: true });
	for (const tree of [parsed.module, parsed.instance]) {
		for (const statement of tree?.content.body ?? []) {
			if (statement.type !== 'ImportDeclaration' || ('importKind' in statement && statement.importKind === 'type')) continue;
			const specifier = String(statement.source.value);
			if (!specifier.endsWith('.svelte')) continue;
			names.add(specifier.split('/').pop()?.slice(0, -'.svelte'.length) ?? specifier);
		}
	}
	return [...names].sort();
}

/** The full actual contract of one component source; nothing is executed. */
export function readComponentContract(
	source: string,
	path: string,
	name: string
): ComponentContract {
	let fields: ReturnType<typeof uiProps>;
	try {
		fields = uiProps(source);
	} catch {
		return fail(path, 'props are unsupported or ambiguous (see factoryUiProps).');
	}
	const defaults = propDefaults(source);
	return {
		name,
		path,
		uid: declaredUid(source),
		tier: declaredTier(source),
		props: fields.map((field) => ({
			name: field.name,
			type: field.type,
			optional: field.optional,
			defaultText: defaults.get(field.name) ?? null,
			kind: propKind(field.type)
		})),
		composed: composedNames(source),
		example: decodeComponentExample(source, path)
	};
}

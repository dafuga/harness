import { parse } from 'svelte/compiler';
import ts from 'typescript';
import { propAliases } from './factoryUiPropAliases';
import { safeUiPropDefault } from './factoryUiPropDefaults';
import {
	propsDeclaration,
	propsType
} from '../../../services/development-tooling/source-index-service/componentSyntax';

function unsupported(): never {
	throw new Error('Unsupported or ambiguous Svelte prop contract');
}

function name(node: ts.Node): string {
	if (!ts.isIdentifier(node) || !/^[A-Za-z_$][\w$]{0,79}$/.test(node.text)) unsupported();
	return node.text;
}

export function uiTypeMembers(
	nodes: ts.NodeArray<ts.TypeElement>,
	depth: number,
	aliases?: ReturnType<typeof propAliases>
) {
	const seen = new Set<string>();
	if (nodes.length > 64) unsupported();
	return nodes.map((n) => {
		if (!ts.isPropertySignature(n) || !n.type || n.modifiers?.length) unsupported();
		const key = name(n.name);
		if (seen.has(key) || ['constructor', 'prototype', '__proto__'].includes(key)) unsupported();
		seen.add(key);
		return { name: key, type: signature(n.type, depth, aliases), optional: !!n.questionToken };
	});
}

// Never forward source text, default expressions, import paths, comments or literal values.
function signature(node: ts.TypeNode, depth = 0, aliases?: ReturnType<typeof propAliases>): string {
	if (depth > 6) unsupported();
	if (ts.isParenthesizedTypeNode(node)) return signature(node.type, depth + 1, aliases);
	if (ts.isArrayTypeNode(node)) return signature(node.elementType, depth + 1, aliases) + '[]';
	if (ts.isTypeReferenceNode(node) && !node.typeArguments) {
		const key = name(node.typeName);
		return aliases ? aliases.expand(key, (local) => signature(local, depth, aliases)) : key;
	}
	if (ts.isTypeLiteralNode(node)) {
		const fields = uiTypeMembers(node.members, depth + 1, aliases);
		if (aliases) fields.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
		return (
			'{ ' + fields.map((f) => f.name + (f.optional ? '?' : '') + ': ' + f.type).join('; ') + ' }'
		);
	}
	switch (node.kind) {
		case ts.SyntaxKind.StringKeyword:
			return 'string';
		case ts.SyntaxKind.NumberKeyword:
			return 'number';
		case ts.SyntaxKind.BooleanKeyword:
			return 'boolean';
		default:
			return unsupported();
	}
}

// Keep the published spelling and declaration order for model facts.
// Only the compatibility guard expands field types and orders nested records.
function propFields(
	file: ts.SourceFile,
	type: ts.TypeNode | undefined,
	aliases?: ReturnType<typeof propAliases>
) {
	const scope = aliases ?? propAliases(file);
	const seen = new Set<string>();
	while (type && ts.isTypeReferenceNode(type) && !type.typeArguments) {
		const key = name(type.typeName);
		if (seen.has(key) || seen.size >= 8) unsupported();
		seen.add(key);
		type = scope.resolve(key);
	}
	if (!type || !ts.isTypeLiteralNode(type)) unsupported();
	return uiTypeMembers(type.members, 0, aliases);
}

function runeProps(
	file: ts.SourceFile,
	node: ts.VariableDeclaration,
	standalone: boolean,
	aliases?: ReturnType<typeof propAliases>
) {
	const fields = propFields(file, propsType(node), aliases);
	if (!ts.isObjectBindingPattern(node.name)) unsupported();
	const keys = node.name.elements.map((entry) => {
		if (entry.dotDotDotToken) unsupported();
		const key = name(entry.propertyName ?? entry.name);
		const field = fields.find((prop) => prop.name === key);
		if (!field) unsupported();
		if (standalone && !safeUiPropDefault(entry.initializer, field.type, field.optional))
			unsupported();
		return key;
	});
	if (keys.length !== fields.length || fields.some((f) => !keys.includes(f.name))) unsupported();
	return fields;
}

function legacyProps(
	file: ts.SourceFile,
	standalone: boolean,
	aliases?: ReturnType<typeof propAliases>
) {
	return file.statements.flatMap((s) => {
		if (
			!ts.isVariableStatement(s) ||
			!s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
		)
			return [];
		if (!(s.declarationList.flags & ts.NodeFlags.Let)) return [];
		return s.declarationList.declarations.map((d) => {
			if (!d.type) unsupported();
			const type = signature(d.type, 0, aliases);
			if (standalone && !safeUiPropDefault(d.initializer, type, false)) unsupported();
			return { name: name(d.name), type, optional: !!d.initializer };
		});
	});
}

/** Read the instance script syntactically. No module evaluation, resolution or compiler host. */
export function uiInstance(source: string) {
	const instance = parse(source, { modern: true }).instance;
	if (!instance) return undefined;
	const { start, end } = instance.content as typeof instance.content & {
		start: number;
		end: number;
	};
	const file = ts.createSourceFile(
		'component.ts',
		source.slice(start, end),
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TS
	);
	const parsed = file as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] };
	if (parsed.parseDiagnostics.length) unsupported();
	return file;
}

export function instanceProps(
	file: ts.SourceFile | undefined,
	standalone = false,
	aliases?: ReturnType<typeof propAliases>
) {
	if (!file) return [];
	const node = propsDeclaration(file);
	const legacy = legacyProps(file, standalone, aliases);
	if (node && legacy.length) unsupported();
	return node ? runeProps(file, node, standalone, aliases) : legacy;
}

export function uiProps(source: string, standalone = false) {
	return instanceProps(uiInstance(source), standalone);
}

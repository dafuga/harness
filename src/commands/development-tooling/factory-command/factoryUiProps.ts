import { parse } from 'svelte/compiler';
import ts from 'typescript';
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

export function uiTypeMembers(nodes: ts.NodeArray<ts.TypeElement>, depth: number) {
	const seen = new Set<string>();
	if (nodes.length > 64) unsupported();
	return nodes.map((n) => {
		if (!ts.isPropertySignature(n) || !n.type) unsupported();
		const key = name(n.name);
		if (seen.has(key) || ['constructor', 'prototype', '__proto__'].includes(key)) unsupported();
		seen.add(key);
		return { name: key, type: signature(n.type, depth), optional: !!n.questionToken };
	});
}

// Never forward source text, default expressions, import paths, comments or literal values.
function signature(node: ts.TypeNode, depth = 0): string {
	if (depth > 6) unsupported();
	if (ts.isArrayTypeNode(node)) return signature(node.elementType, depth + 1) + '[]';
	if (ts.isTypeReferenceNode(node) && !node.typeArguments) return name(node.typeName);
	if (ts.isTypeLiteralNode(node)) {
		const fields = uiTypeMembers(node.members, depth + 1);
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

function propFields(file: ts.SourceFile, type: ts.TypeNode | undefined) {
	if (!type) unsupported();
	if (ts.isTypeLiteralNode(type)) return uiTypeMembers(type.members, 0);
	if (!ts.isTypeReferenceNode(type) || type.typeArguments) unsupported();
	const key = name(type.typeName);
	return localFields(file, key);
}

function localFields(file: ts.SourceFile, key: string) {
	const found = file.statements.filter(
		(s) => (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) && s.name.text === key
	);
	if (found.length !== 1) unsupported();
	const decl = found[0];
	if (ts.isInterfaceDeclaration(decl) && !decl.heritageClauses && !decl.typeParameters)
		return uiTypeMembers(decl.members, 0);
	if (ts.isTypeAliasDeclaration(decl) && ts.isTypeLiteralNode(decl.type) && !decl.typeParameters)
		return uiTypeMembers(decl.type.members, 0);
	return unsupported();
}

function runeProps(file: ts.SourceFile, node: ts.VariableDeclaration, standalone: boolean) {
	const fields = propFields(file, propsType(node));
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

function legacyProps(file: ts.SourceFile, standalone: boolean) {
	return file.statements.flatMap((s) => {
		if (
			!ts.isVariableStatement(s) ||
			!s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
		)
			return [];
		if (!(s.declarationList.flags & ts.NodeFlags.Let)) return [];
		return s.declarationList.declarations.map((d) => {
			if (!d.type) unsupported();
			const type = signature(d.type);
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
	return ts.createSourceFile(
		'component.ts',
		source.slice(start, end),
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TS
	);
}

export function instanceProps(file: ts.SourceFile | undefined, standalone = false) {
	if (!file) return [];
	const node = propsDeclaration(file);
	const legacy = legacyProps(file, standalone);
	if (node && legacy.length) unsupported();
	return node ? runeProps(file, node, standalone) : legacy;
}

export function uiProps(source: string, standalone = false) {
	return instanceProps(uiInstance(source), standalone);
}

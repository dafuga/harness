import ts from 'typescript';

function invalid(): never {
	throw new Error('Invalid visual fixture props');
}
function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}
function plainText(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value.length <= 2048 &&
		!/[<>\x60]|=>|\$\{|\p{Cc}|(?:javascript|vbscript|data)\s*:|\bfunction\s*\(/iu.test(value)
	);
}
function safe(value: unknown, depth = 0): void {
	if (depth > 8) invalid();
	if (typeof value === 'boolean' || Number.isFinite(value) || plainText(value)) return;
	if (Array.isArray(value)) {
		if (value.length > 128) invalid();
		for (const child of value) safe(child, depth + 1);
		return;
	}
	safeRecord(value, depth);
}
function safeRecord(value: unknown, depth: number) {
	if (!record(value) || Object.keys(value).length > 64) invalid();
	for (const [key, child] of Object.entries(value)) {
		if (
			!/^[a-zA-Z_][\w]{0,79}$/.test(key) ||
			['constructor', 'prototype', '__proto__', 'snippetText'].includes(key)
		)
			invalid();
		safe(child, depth + 1);
	}
}
function snippet(value: unknown) {
	if (
		!record(value) ||
		Object.keys(value).length !== 1 ||
		!plainText(value.snippetText) ||
		!value.snippetText.trim()
	)
		invalid();
}
function members(node: ts.TypeLiteralNode, value: unknown) {
	if (!record(value)) invalid();
	const keys = new Set(Object.keys(value));
	for (const field of node.members) {
		if (!ts.isPropertySignature(field) || !ts.isIdentifier(field.name) || !field.type) invalid();
		const key = field.name.text;
		if (keys.delete(key)) typed(field.type, value[key]);
		else if (!field.questionToken) invalid();
	}
	if (keys.size) invalid();
}
function typed(node: ts.TypeNode, value: unknown): void {
	if (ts.isArrayTypeNode(node)) {
		if (!Array.isArray(value)) invalid();
		for (const entry of value) typed(node.elementType, entry);
		return;
	}
	if (ts.isTypeLiteralNode(node)) {
		members(node, value);
		return;
	}
	// Named types are opaque. Do not follow imports to interpret them.
	if (ts.isTypeReferenceNode(node)) {
		if (!ts.isIdentifier(node.typeName) || node.typeName.text === 'Snippet') invalid();
		return;
	}
	if (typeof value !== ts.tokenToString(node.kind)) invalid();
}
function check(type: string, value: unknown) {
	safe(value);
	// This signature was normalized from the committed component by uiProps.
	const file = ts.createSourceFile('type.ts', 'type T = ' + type, ts.ScriptTarget.Latest);
	const statement = file.statements[0];
	if (!ts.isTypeAliasDeclaration(statement)) invalid();
	typed(statement.type, value);
}
export function checkFixtureProps(
	props: Record<string, unknown>,
	fields: { name: string; type: string; optional: boolean }[]
) {
	const keys = new Set(Object.keys(props));
	if (!keys.size) invalid();
	for (const { name, type, optional } of fields) {
		if (!keys.delete(name)) {
			if (!optional) invalid();
			continue;
		}
		if (['constructor', 'prototype', '__proto__', 'snippetText'].includes(name)) invalid();
		if (type === 'Snippet' && optional) snippet(props[name]);
		else check(type, props[name]);
	}
	if (keys.size) invalid();
}

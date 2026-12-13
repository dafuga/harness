// @harness-uid u_kw7hf3onif
import { parse } from 'svelte/compiler';
import ts from 'typescript';
import { uiInstance } from './factoryUiProps';
import { safeUiPropDefault } from './factoryUiPropDefaults';
import { propsDeclaration } from '../../../services/development-tooling/source-index-service/componentSyntax';

const hub = 'packages/hub/src/';
export const frame = hub + 'components/shared-primitives/HubFrame.svelte';
const page = hub + 'built/pages/HubRemindersPage.svelte';
const button = hub + 'built/components/shared-primitives/NewReminderButton.svelte';
const pins = new Map([
	[frame, '244bea9acb6ca3b5946e3cba03a260dd079b1cac'],
	[page, '94f3156558669c7e75085a5101b5a50b598b0da9'],
	[button, '468453e5fc591928f386c53f566493ec53b99517']
]);
const chips = ['HubRemindersChip', 'HubRemindersRow', 'HubRemindersGroup'];
function invalid(): never {
	throw Error('Unverified generated props');
}

function imports(file: ts.SourceFile, path: string) {
	const expected =
		new Map([
			[page, chips],
			[frame, ['Snippet']]
		]).get(path) ?? [];
	const source = path === page ? './HubRemindersPage.types' : 'svelte';
	const names = file.statements.filter(ts.isImportDeclaration).flatMap((s) => {
		const clause = s.importClause;
		if (!ts.isStringLiteral(s.moduleSpecifier) || s.moduleSpecifier.text !== source) invalid();
		if (!clause?.isTypeOnly || clause.name || s.attributes) invalid();
		const list = clause.namedBindings;
		if (!list || !ts.isNamedImports(list)) invalid();
		return list.elements.map((e) => (e.propertyName ? invalid() : e.name.text));
	});
	if (names.length !== expected.length || expected.some((n) => !names.includes(n))) invalid();
}

function validateScript(file: ts.SourceFile, node: ts.VariableDeclaration) {
	for (const s of file.statements) {
		if (ts.isImportDeclaration(s)) continue;
		if (ts.canHaveModifiers(s) && ts.getModifiers(s)?.length) invalid();
		if (!ts.isVariableStatement(s) && !ts.isFunctionDeclaration(s) && !ts.isExpressionStatement(s))
			invalid();
	}
	function visit(n: ts.Node) {
		if (ts.isIdentifier(n) && n.text === '$props' && n.parent !== node.initializer) invalid();
		ts.forEachChild(n, visit);
	}
	visit(file);
}

function field(m: ts.TypeElement, file: ts.SourceFile) {
	if (!ts.isPropertySignature(m) || !ts.isIdentifier(m.name) || !m.type || m.modifiers) invalid();
	const type = ts
		.createPrinter({ removeComments: true })
		.printNode(ts.EmitHint.Unspecified, m.type, file);
	return { name: m.name.text, type, optional: !!m.questionToken };
}

function bindings(path: string, node: ts.VariableDeclaration, file: ts.SourceFile) {
	if (!node.type || !ts.isTypeLiteralNode(node.type) || !ts.isObjectBindingPattern(node.name))
		invalid();
	const fields = node.type.members.map((m) => field(m, file));
	const keys = node.name.elements;
	if (keys.length !== fields.length || new Set(fields.map((f) => f.name)).size !== fields.length)
		invalid();
	fields.forEach(({ name, type, optional }, i) => {
		const key = keys[i];
		if (
			key.propertyName ||
			key.dotDotDotToken ||
			!ts.isIdentifier(key.name) ||
			key.name.text !== name
		)
			invalid();
		if ((path === frame && name === 'children') || type.includes('=>')) {
			if (key.initializer) invalid();
		} else if (!safeUiPropDefault(key.initializer, type, optional)) invalid();
	});
	return fields;
}

// Only the reviewed component blobs may use this alternative to verbatim source.
// The API caller still compares every returned field against pinned declarations.
export function reviewedProps(path: string, source: string, blob?: string) {
	if (!pins.has(path)) return undefined;
	if (blob !== undefined && pins.get(path) !== blob) invalid();
	if (parse(source, { modern: true }).module) invalid();
	const file = uiInstance(source) ?? invalid();
	imports(file, path);
	const node = propsDeclaration(file) ?? invalid();
	checkCall(node);
	validateScript(file, node);
	return bindings(path, node, file);
}

function checkCall(node: ts.VariableDeclaration) {
	const call = node.initializer;
	if (!call || !ts.isCallExpression(call) || call.arguments.length || call.typeArguments) invalid();
	if (!ts.isIdentifier(call.expression) || call.expression.text !== '$props') invalid();
}

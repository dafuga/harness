// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { uiInstance } from './factoryUiProps';

const root = 'packages/hub/src/built/';
const page = root + 'pages/HubRemindersPage.svelte';
const button = root + 'components/shared-primitives/NewReminderButton.svelte';
const from = './HubRemindersPage.types';
const propsName = 'HubRemindersPageProps';

function invalid(): never {
	throw new Error('Unverified reminder API');
}
function digest(text: string) {
	return createHash('sha256').update(text).digest('hex');
}

// Only extract field signatures from the reviewed, self-contained declaration blob.
// Never follow a transitive import or evaluate source from the application.
function fields(members: ts.NodeArray<ts.TypeElement>) {
	return members.map((m) => {
		if (!ts.isPropertySignature(m) || !ts.isIdentifier(m.name) || !m.type) invalid();
		return { name: m.name.text, type: m.type.getText(), optional: !!m.questionToken };
	});
}

function buttonFields(file: ts.SourceFile) {
	const statement = file.statements[0];
	if (!ts.isVariableStatement(statement)) invalid();
	const type = statement.declarationList.declarations[0].type;
	if (!type || !ts.isTypeLiteralNode(type)) invalid();
	return fields(type.members);
}

export function reminderFacts(
	path: string,
	source: string,
	load: (p: string) => ts.SourceFile | undefined
) {
	if (path === button) {
		if (digest(source) !== '047d8db525e5b75129d04f35732ad70a962a1e3d99008577e8aaa9af845147e3')
			invalid();
		return { props: buttonFields(uiInstance(source) ?? invalid()) };
	}
	if (path !== page) return undefined;
	// Formatted revision 24cd8e0: types digest below is unchanged and its script bytes match the parent.
	if (digest(source) !== '7e48e5c2da4068080fb45bbdbd16b4700012dff1a88049e014482bb280eeb83a')
		invalid();
	const file = load(root + 'pages/HubRemindersPage.types.ts');
	if (
		!file ||
		digest(file.text) !== '5ebf875acc334b64b6d33dd370ecbe227015073b145856a0694baba3951f3f37'
	)
		invalid();
	const shapes = file.statements.map((s) => {
		if (!ts.isInterfaceDeclaration(s)) invalid();
		return { name: s.name.text, fields: fields(s.members) };
	});
	const props = shapes.find((s) => s.name === propsName)?.fields ?? invalid();
	const typeShapes = shapes.filter((s) => s.name !== propsName);
	const typeImports = typeShapes.map(({ name }) => ({ name, from }));
	return { props, typeShapes, typeImports };
}

// Identical instance scripts already preserve the API. Reconstructed signatures
// must pass the separate field, binding, import and default checks.
export function sameReminderApi(
	path: string,
	original: () => ts.SourceFile | undefined,
	candidate: string
) {
	if (path !== page && path !== button) return false;
	const file = uiInstance(candidate);
	const prior = original();
	if (!file || !prior) invalid();
	const print = ts.createPrinter({ removeComments: true });
	return print.printFile(file) === print.printFile(prior);
}

import { propAliases } from './factoryUiPropAliases';
import ts from 'typescript';
import { z } from 'zod';
import { propsDeclaration } from '../../../services/development-tooling/source-index-service/componentSyntax';
import { instanceProps, uiInstance } from './factoryUiProps';

function invalid(): never {
	throw new Error('Invalid new UI target contract');
}

function dataKey(key: string) {
	if (!/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(key)) return false;
	if (
		/^(?:__proto__|prototype|constructor|snippetText|actions?|handler|script|html|href|src|url|command)$/i.test(
			key
		)
	)
		return false;
	return !/^on(?:[A-Z]|click|input|change|submit|load|error)/.test(key);
}

const scalar = /^(?:string|number|boolean)$/;
function dataType(type: string) {
	if (scalar.test(type)) return true;
	if (!type.endsWith('[]')) return false;
	const base = type.slice(0, -2);
	if (scalar.test(base)) return true;
	if (!base.startsWith('{ ') || !base.endsWith(' }')) return false;
	return recordType(base);
}
function recordType(base: string) {
	const fields = base.slice(2, -2).split('; ');
	const keys = new Set<string>();
	for (const field of fields) {
		const [key, value, ...extra] = field.split(': ');
		if (extra.length || !dataKey(key) || keys.has(key) || !scalar.test(value)) return false;
		keys.add(key);
	}
	return keys.size <= 64;
}

// No free-form TypeScript, named references, event handlers or executable defaults.
const field = z.strictObject({
	name: z.string().refine(dataKey),
	type: z.string().max(2048).refine(dataType),
	optional: z.literal(false)
});
export const newTargetContract = z
	.array(field)
	.min(1)
	.max(64)
	.refine((fields) => new Set(fields.map((f) => f.name)).size === fields.length);

function emptyDefault(value: ts.Expression, type: string) {
	if (type.endsWith('[]')) return ts.isArrayLiteralExpression(value) && value.elements.length === 0;
	if (type === 'string') return ts.isStringLiteral(value) && value.text === '';
	if (type === 'number') return ts.isNumericLiteral(value) && value.text === '0';
	return value.kind === ts.SyntaxKind.FalseKeyword;
}

function bindings(node: ts.VariableDeclaration, contract: z.infer<typeof newTargetContract>) {
	if (!ts.isObjectBindingPattern(node.name)) invalid();
	const expected = new Map(contract.map((f) => [f.name, f.type]));
	for (const entry of node.name.elements) {
		if (!ts.isIdentifier(entry.name) || entry.propertyName || !entry.initializer) invalid();
		const type = expected.get(entry.name.text);
		if (!type || !emptyDefault(entry.initializer, type)) invalid();
		expected.delete(entry.name.text);
	}
	if (expected.size) invalid();
}

// The signed grammar permits only flat records of scalar fields in an array.
function orderedType(type: string) {
	if (!type.startsWith('{ ')) return type;
	return (
		'{ ' +
		type
			.slice(2, -4)
			.split('; ')
			.sort((a, b) => (a.split(':')[0] < b.split(':')[0] ? -1 : 1))
			.join('; ') +
		' }[]'
	);
}

export function assertNewTarget(source: string, contract: z.infer<typeof newTargetContract>) {
	const file = uiInstance(source);
	if (!file) invalid();
	const aliases = propAliases(file);
	const fields = instanceProps(file, true, aliases);
	if (aliases.used.size || fields.length !== contract.length) invalid();
	for (const field of fields) {
		const expected = contract.find((f) => f.name === field.name);
		if (!expected || field.optional || field.type !== orderedType(expected.type)) invalid();
	}
	const node = propsDeclaration(file);
	if (!node?.initializer || !ts.isCallExpression(node.initializer)) invalid();
	if (node.initializer.arguments.length || node.initializer.typeArguments) invalid();
	if (!node.type || !ts.isTypeLiteralNode(node.type)) invalid();
	bindings(node, contract);
}

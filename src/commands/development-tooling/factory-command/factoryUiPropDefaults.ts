import ts from 'typescript';

function scalar(node: ts.Expression) {
	if (ts.isStringLiteralLike(node)) return 'string';
	if (ts.isNumericLiteral(node)) return 'number';
	if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword)
		return 'boolean';
	return undefined;
}

function safeField(property: ts.ObjectLiteralElementLike, depth: number): boolean {
	if (!ts.isPropertyAssignment(property)) return false;
	if (!ts.isIdentifier(property.name) && !ts.isStringLiteral(property.name)) return false;
	if (['__proto__', 'prototype', 'constructor'].includes(property.name.text)) return false;
	return literal(property.initializer, depth + 1);
}

// The tester mounts without props. Validate syntax only, never evaluate a default.
function literal(node: ts.Expression, depth: number): boolean {
	if (depth > 8) return false;
	if (ts.isArrayLiteralExpression(node))
		return node.elements.every((value) => literal(value, depth + 1));
	if (ts.isObjectLiteralExpression(node))
		return node.properties.every((property) => safeField(property, depth));
	return !!scalar(node);
}

function noopArrow(node: ts.Expression): boolean {
	return (
		ts.isArrowFunction(node) &&
		!node.modifiers?.length &&
		!node.parameters.length &&
		ts.isBlock(node.body) &&
		node.body.statements.length === 0
	);
}

export function safeUiPropDefault(
	value: ts.Expression | undefined,
	type: string,
	optional: boolean
): boolean {
	if (!value) return optional;
	if (type.startsWith('(') && type.includes('=>') && !type.endsWith('[]')) return noopArrow(value);
	if (!literal(value, 0)) return false;
	if (type.endsWith('[]'))
		return (
			ts.isArrayLiteralExpression(value) &&
			value.elements.every((entry) => safeUiPropDefault(entry, type.slice(0, -2), false))
		);
	if (type.startsWith('{')) return ts.isObjectLiteralExpression(value);
	if (['string', 'number', 'boolean'].includes(type)) return scalar(value) === type;
	// The target may reference a named type. Never follow imports to infer its domain.
	return true;
}

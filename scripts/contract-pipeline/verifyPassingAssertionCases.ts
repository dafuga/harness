// @harness-uid u_h2cj5iwl23
import ts from 'typescript';
import { assertionNames } from './contractAssertionCases';

export function verifyPassingAssertionCases(path: string, text: string, passed: Set<string>) {
	const names = assertionNames(text);
	const body = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
	const realAssertions = new Set<string>();
	for (const node of body.statements) {
		if (!ts.isExpressionStatement(node) || !ts.isCallExpression(node.expression)) continue;
		const call = node.expression;
		if (!/^(?:test|it)$/.test(call.expression.getText(body))) continue;
		const [name, callback] = call.arguments;
		if (
			name &&
			ts.isStringLiteralLike(name) &&
			callback &&
			/(?:\b(?:expect|assert)[.(]|\bexpectContractError\s*\()/.test(callback.getText(body))
		)
			realAssertions.add(name.text);
	}
	const absent = names.filter((name) => !passed.has(name) || !realAssertions.has(name));
	if (absent.length) throw new Error('Missing passing contract assertions: ' + absent.join(', '));
	return names;
}

import { isDeepStrictEqual } from 'node:util';
import type { FactoryAiExpectation, FactoryAiToolCall } from './ScriptedFactoryAi.types';
import type { FactoryDataBag } from './FactoryLineRunner.types';

function kind(value: unknown) {
	if (value === null) return 'null';
	return Array.isArray(value) ? 'array' : typeof value;
}

/** Compare ordered capabilities and exact structured arguments independently of prose. */
export function judgeFactoryAi(
	calls: readonly FactoryAiToolCall[],
	output: FactoryDataBag,
	expected: FactoryAiExpectation
) {
	const sameCount = calls.length === expected.tools.length;
	const tools =
		sameCount &&
		calls.every(({ tool, action, target }, index) => {
			const want = expected.tools[index];
			return tool === want.tool && action === want.action && target === want.target;
		});
	const inputs =
		sameCount &&
		calls.every(({ input }, index) => isDeepStrictEqual(input, expected.tools[index].input));
	const shape = Object.entries(expected.shape).every(
		([key, type]) => Object.hasOwn(output, key) && kind(output[key]) === type
	);
	return [
		{ name: 'tools', passed: tools },
		{ name: 'inputs', passed: inputs },
		{ name: 'output shape', passed: shape }
	];
}

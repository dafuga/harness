import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { categoryOf } from '../../packages/desktop/src/utils/shared-primitives/categoryOf';

test('Maps route and rendering kinds', () => {
	const inputs = ['page', 'endpoint', 'api', 'shell', 'component', 'layout'];
	const outputs = inputs.map(categoryOf);
	expect(outputs).toEqual(['pages', 'apis', 'apis', 'components', 'components', 'layouts']);
	recordExampleCases(
		{
			unitId: 'desktop.function.category-of',
			symbol: 'categoryOf',
			state: 'maps-route-and-rendering-kinds',
			evidence: 'examples-cases',
			file: 'maps-route-and-rendering-kinds.json'
		},
		inputs.map((kind, index) => ({ name: `maps ${kind}`, input: { kind }, output: outputs[index] }))
	);
});

test('Maps declared logic kinds', () => {
	const inputs = ['function', 'shared-function', 'config', 'service', 'model'];
	const outputs = inputs.map(categoryOf);
	expect(outputs).toEqual(['functions', 'functions', 'configs', 'services', 'models']);
	recordExampleCases(
		{
			unitId: 'desktop.function.category-of',
			symbol: 'categoryOf',
			state: 'maps-declared-logic-kinds',
			evidence: 'examples-cases',
			file: 'maps-declared-logic-kinds.json'
		},
		inputs.map((kind, index) => ({ name: `maps ${kind}`, input: { kind }, output: outputs[index] }))
	);
});

test('Returns null for ordinary unrecognized kinds', () => {
	const inputs = ['', 'unknown-unit', 'Page'];
	const outputs = inputs.map(categoryOf);
	expect(outputs).toEqual([null, null, null]);
	recordExampleCases(
		{
			unitId: 'desktop.function.category-of',
			symbol: 'categoryOf',
			state: 'returns-null-for-ordinary-unrecognized-kinds',
			evidence: 'examples-cases',
			file: 'returns-null-for-ordinary-unrecognized-kinds.json'
		},
		inputs.map((kind, index) => ({
			name: `returns null for ${JSON.stringify(kind)}`,
			input: { kind },
			output: outputs[index]
		}))
	);
});

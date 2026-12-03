export const item = { name: ' accountId ', type: ' string ' };
export const scenario = {
	schemaVersion: 1,
	id: 'account-flow',
	title: 'Account flow',
	kind: 'headless',
	units: ['function.unit-types'],
	states: [{ id: 'valid-input', title: 'Valid input', coverage: 'required' }],
	viewports: [],
	tests: [
		{
			id: 'valid-input',
			kind: 'unit',
			runner: 'vitest',
			target: 'test/examples/function.unit-types.test.ts'
		}
	],
	evidence: []
};

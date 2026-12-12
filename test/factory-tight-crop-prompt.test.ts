import { expect, test } from 'vitest';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';

const selectionRules = [
	'{"selector":"<one exact domBounds selector>","artboardId":"<capture id>"}',
	'never multiple selectors',
	'measured parent',
	'same four edges',
	'Only sections',
	'Copy its x, y, width and height unchanged',
	'disjoint',
	'neighbouring heading',
	'between selected elements',
	'another measured capture',
	'keep every required control and item',
	'never trim'
];

test('select-and-crop sees every measured board, tight section boundaries and one shared instance', async () => {
	const spec = readRunSpec(process.cwd(), 'UIPlanFactory');
	const step = spec.steps.find((s) => s.id === 'select-and-crop')!;
	const captures = ['wide', 'narrow'].map((id, i) => ({
		id,
		width: 500,
		height: 400,
		png: 'iVBORw0KGgo' + i,
		domBounds: [{ selector: 'button:nth-of-type(2)', x: 12 + i, y: 30, width: 64, height: 32 }]
	}));
	const facts = {
		'plan-sections output': [{ id: 'intro', content: 'Exclude actions' }],
		'plan-shared output': [{ name: 'ActionButton' }],
		'DOM element inventory': [{ selector: 'button' }],
		'rendered artboard': captures[0],
		'artboard captures': captures,
		unrelated: 'do not project'
	};
	const tally = { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] };
	const call = paidStepModel(
		{
			spec,
			tally,
			ledger: runLedger(spec),
			caller: async (request) => {
				const { prompt, model } = request;
				const projected = JSON.parse(prompt.split('Facts:\n')[1]);
				expect(projected['artboard captures']).toEqual(
					captures.map((board, index) => ({
						...board,
						png: '[attached image ' + (index + 1) + ']'
					}))
				);
				expect(request).toMatchObject({ images: captures.map((b) => b.png) });
				expect(prompt).not.toMatch(/do not project|iVBOR/);
				for (const term of [
					'tight',
					'one representative',
					...selectionRules,
					'never the whole artboard',
					'exclusions',
					'domBounds'
				])
					expect(prompt).toContain(term);
				return { model, costUsd: 0, data: {} };
			}
		},
		step
	);
	await call({ prompt: 'legacy prompt', facts });
});

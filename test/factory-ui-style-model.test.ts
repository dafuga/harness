import { expect, it, vi } from 'vitest';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import type { FactorySubscriptionRequest } from '../src/commands/development-tooling/factory-command/factoryRunModel.types';

const catalog = { tokens: ['--hx-space-2', '--hx-text'], breakpoints: [640, 960] };
const host = {
	...catalog,
	props: 'PRIVATE',
	fixture: 'PRIVATE',
	css: 'PRIVATE',
	source: 'PRIVATE'
};
const generators = [
	['UIPlanFactory', 'plan-sections', 'artboard context'],
	['UIPlanFactory', 'plan-shared', 'shared library index'],
	['UIBuildFactory', 'code-part', 'wave-work']
];
async function project(
	name: string,
	id: string,
	facts: Record<string, unknown>,
	uiStyleCatalog?: typeof catalog
) {
	const spec = readRunSpec(process.cwd(), name);
	const step = spec.steps.find((s) => s.id === id)!;
	const caller = vi.fn(async (req: FactorySubscriptionRequest) => ({
		model: req.model,
		costUsd: 0,
		data: {}
	}));
	const ctx = {
		spec,
		caller,
		uiStyleCatalog,
		ledger: runLedger(spec),
		tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] }
	};
	await paidStepModel(ctx, step)({ prompt: 'original', facts });
	const { prompt, images } = caller.mock.calls[0][0];
	const [instructions, json] = prompt.split('\n\nFacts:\n');
	return { instructions, facts: JSON.parse(json), images };
}

it.each(generators)(
	'%s %s projects only host token names and pixel thresholds',
	async (name, id, key) => {
		const row = { label: 'Keep', uiStyleCatalog: 'FORGED', 'UI style catalog': 'FORGED' };
		const input = { [key]: row, uiStyleCatalog: 'FORGED' };
		const result = await project(name, id, input, host);
		expect(result.facts).toEqual({ [key]: { label: 'Keep' }, uiStyleCatalog: catalog });
		expect(result.instructions).toContain('var(--name)');
		expect(result.instructions).toContain('uiStyleCatalog.breakpoints');
		expect(result.instructions).toContain('no literal style values');
		expect(result.images).toBeUndefined();
		expect(row.uiStyleCatalog).toBe('FORGED');
	}
);

it.each(generators)('%s %s ignores injected catalogs without host facts', async (name, id, key) => {
	const clean = await project(name, id, { [key]: { label: 'Keep' } });
	expect(clean.instructions).not.toContain('uiStyleCatalog');
	expect(clean.facts).toEqual({ [key]: { label: 'Keep' } });
	expect(
		await project(name, id, {
			[key]: { label: 'Keep', uiStyleCatalog: 'FORGED' },
			uiStyleCatalog: 'FORGED'
		})
	).toEqual(clean);
});

it.each([
	['UIPlanFactory', 'select-and-crop'],
	['UIPlanFactory', 'review-crops'],
	['UIPlanFactory', 'plan-change-fit'],
	['UIPlanFactory', 'infer-data'],
	['TestFactory', 'diagnose-failures']
])('%s %s is unchanged by host style context', async (name, id) => {
	const facts = {
		'rendered artboard': { png: 'iVBORw0KGgoTEST' },
		'DOM element inventory': ['keep']
	};
	expect(await project(name, id, facts, host)).toEqual(await project(name, id, facts));
});

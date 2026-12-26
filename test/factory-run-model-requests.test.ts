import { expect, it } from 'vitest';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';

it('keeps UI model requests aligned with the declared plan and build inputs', async () => {
	const label = 'plan-sections output: page main sections';
	const sections = [{ id: 'one', title: 'Account', content: 'Open the profile' }];
	const facts = {
		'DOM element inventory': ['profile'],
		'infer-data output': 'user',
		'artboard context': 'Profile',
		'rework feedback': 'Show name',
		unrelated: 'A'.repeat(50000)
	};
	const files = [{ path: 'src/Shell.svelte', content: '<main>Shell</main>' }];
	const run = async (name: string, id: string, sample: Record<string, string>) => {
		const spec = readRunSpec(process.cwd(), name);
		const step = spec.steps.find((s) => s.id === id)!;
		const call = paidStepModel(
			{
				spec,
				ledger: runLedger(spec),
				tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] },
				caller: async ({ model, prompt, schema }) => {
					if (id === 'plan-sections') {
						expect.soft(prompt).toContain('Show name');
						expect.soft(prompt.length).toBeLessThan(2000);
						expect.soft(schema.safeParse({ field0: 'legacy prose' }).success).toBe(false);
						expect.soft(schema.safeParse({ field0: [] }).success).toBe(false);
						return { model, costUsd: 0, data: { field0: sections } };
					}
					expect(prompt).toContain('every judge row');
					expect(prompt).not.toContain('Code one UI part');
					return { model, costUsd: 0, data: schema.parse({ 'ui-part-code': { files } }) };
				}
			},
			step,
			{ model: 'claude-haiku-5-5', effort: 'max' },
			sample
		);
		return call({
			prompt: id === 'code-part' ? 'Code one UI part' : 'Plan sections',
			facts:
				id === 'code-part' ? { 'judge-rows': [{ part: 'shell' }, { part: 'settings' }] } : facts
		});
	};
	const plan = await run('UIPlanFactory', 'plan-sections', { [label]: 'legacy prose' });
	expect(plan).toEqual({ [label]: sections });
	const code = await run('UIBuildFactory', 'code-part', { 'ui-part-code': 'one part' });
	expect(code).toEqual({ 'ui-part-code': JSON.stringify({ files }) });
});

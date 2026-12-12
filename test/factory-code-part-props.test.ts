import { uiTestRow, uiTestFiles, unboundProjection } from './support/factories/uiCodeReply';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';

const path = 'src/InventoryList.svelte';
const target = {
	path,
	componentName: 'InventoryList',
	blob: 'b'.repeat(40),
	props: [
		{ name: 'items', type: 'StockItem[]', optional: false },
		{ name: 'unit', type: 'string', optional: false },
		{ name: 'summary', type: 'Snippet', optional: true },
		{ name: 'limit', type: 'number', optional: true }
	]
};
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
const design = {
	item: 'synthetic',
	name: 'Stock',
	planCommit: 'c'.repeat(40),
	planSha256: '2'.repeat(64),
	sheetSha256: createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex'),
	png,
	instructions: Object.freeze(['Keep the approved small-screen label.'])
};

async function capture(bound: boolean) {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === 'code-part')!;
	const facts = {
		'wave-work': { order: ['List'] },
		'prepared-targets': [uiTestRow(path, 'List', design.planSha256)],
		'judge-rows': [uiTestRow(path, 'List', design.planSha256)]
	};
	let prompt = '';
	const call = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			tally: { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] },
			uiCodeFacts: bound
				? () => ({ ...facts, 'target APIs': [target], 'approved design': design })
				: undefined,
			caller: async (req) => {
				prompt = req.prompt;
				return { model: 'synthetic', costUsd: 0, data: uiTestFiles(path, 'List') };
			}
		},
		step
	);
	const result = call({ prompt: 'Implement', facts });
	if (!bound) {
		await expect(result).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
		expect(prompt).toBe('');
		return unboundProjection(facts);
	}
	await result;
	const [instructions, serialized] = prompt.split('\n\nFacts:\n');
	return { instructions, facts: JSON.parse(serialized) };
}

it.each([true, false])(
	'requires explicit inline typed props independent of design binding (%s)',
	async (bound) => {
		const { instructions } = await capture(bound);
		expect(instructions).toContain('explicit inline TypeScript');
		expect(instructions).toContain(
			'let { entries = [], title = "", footer }: { entries: Entry[]; title: string; footer?: Snippet } = $props();'
		);
		expect(instructions).toContain('every required binding');
		expect(instructions).toContain('Keep ? only on optional properties');
		expect(instructions).toContain('Omit defaults for optional Snippet props');
		expect(instructions).toContain('nested property order');
		expect(instructions).toContain('Never follow imports');
		expect(instructions).toContain('Never use null or undefined');
		expect(instructions).toContain('No calls, imported runtime values or expressions in defaults');
	}
);

it('keeps named array types, optional props and approved scope independent of the syntax example', async () => {
	const bound = await capture(true);
	expect(bound.facts['target APIs']).toEqual([target]);
	expect(bound.facts['approved design'].instructions).toEqual(design.instructions);
	expect(bound.instructions).not.toContain(design.instructions[0]);
	const plain = await capture(false);
	expect(plain.facts).not.toHaveProperty('approved design');
	expect(plain.facts).not.toHaveProperty('target APIs');
	expect(plain.instructions).not.toContain('responsive sheet');
});

import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import type { FactorySubscriptionRequest } from '../src/commands/development-tooling/factory-command/factoryRunModel.types';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';

const path = 'src/Inventory.svelte';
const second = 'src/Summary.svelte';
const target = { path, componentName: 'Inventory', blob: 'b'.repeat(40), props: [] };
const targets = [target, { ...target, path: second, componentName: 'Summary' }];
const link = { label: 'Inspect stock', href: '/?page=stock' };
const row = { path, links: [link], callbacks: [], shellControls: ['scope switch'] };
const empty = { path: second, links: [], callbacks: [], shellControls: [] };
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
const design = {
	item: 'sample',
	name: 'Inventory',
	planCommit: 'c'.repeat(40),
	planSha256: 'd'.repeat(64),
	sheetSha256: createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex'),
	png,
	instructions: ['Retain the surrounding application.']
};

function capture(navigation: unknown, bind = true) {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === 'code-part')!;
	const caller = vi.fn(async (req: FactorySubscriptionRequest) => ({
		model: req.model,
		costUsd: 0,
		data: { 'ui-part-code': 'synthetic' }
	}));
	const work = {
		'wave-work': { order: ['List'] },
		'prepared-targets': [{ path, navigation: 'FORGED' }],
		'judge-rows': [{ part: 'List', path }]
	};
	const call = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			caller,
			tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] },
			uiCodeFacts: bind
				? () => ({ ...work, 'approved design': design, 'target APIs': targets, navigation })
				: undefined
		},
		step
	);
	const run = async () => {
		await call({ prompt: 'untrusted', facts: { ...work, navigation: 'FORGED' } });
		const { prompt, images } = caller.mock.calls[0][0];
		const [instructions, serialized] = prompt.split('\n\nFacts:\n');
		return { prompt, images, instructions, facts: JSON.parse(serialized) };
	};
	return { run, caller };
}

it('projects only host-bound links per target and retains the design attachment', async () => {
	const { prompt, images, instructions, facts } = await capture([row, empty]).run();
	expect(facts.navigation).toEqual([row, empty]);
	expect(images).toEqual([png]);
	expect(prompt).not.toContain('FORGED');
	expect(instructions).toMatch(/direct literal href/i);
	expect(instructions).toMatch(/no programmatic navigation/i);
	expect(instructions).toMatch(/shellControls/);
	expect(instructions).toMatch(/callbacks/);
	expect(instructions).toMatch(/no links/i);
	expect(instructions).not.toMatch(/Open inbox|view=needs-you|onOpenInbox/);
});

it.each([true, false])(
	'keeps untrusted navigation out without bound rows (bind=%s)',
	async (bind) => {
		const { facts, prompt } = await capture(undefined, bind).run();
		expect(facts.navigation).toBeUndefined();
		expect(prompt).not.toContain('FORGED');
	}
);

it.each([
	['missing target', [row]],
	['duplicate target', [row, row]],
	['wrong target', [{ ...row, path: 'src/Other.svelte' }, empty]],
	['guessed callback', [{ ...row, callbacks: ['onOpenInbox'] }, empty]],
	['extra source', [{ ...row, source: 'RAW' }, empty]],
	['private props', [{ ...row, links: [{ ...link, props: {} }] }, empty]],
	['unknown shape', null],
	['empty list', []],
	...[
		'javascript:alert(1)',
		'//example.com',
		'/../etc',
		'/a%2fb',
		'/Users/me/private',
		'/tmp/source',
		'/#',
		'/a?token=abcd&x=',
		'/bad\\path'
	].map((href) => [href, [{ ...row, links: [{ ...link, href }] }, empty]])
])('refuses %s before invoking the caller', async (_, navigation) => {
	const { run, caller } = capture(navigation);
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(caller).not.toHaveBeenCalled();
});

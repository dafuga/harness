import { expect, it, vi } from 'vitest';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import type { FactorySubscriptionRequest } from '../src/commands/development-tooling/factory-command/factoryRunModel.types';
import { uiTestRow, uiTestFiles, uiTestBinding } from './support/factories/uiCodeReply';

const path = 'src/Inventory.svelte';
const item = uiTestRow(path, 'List', 'a'.repeat(64));
const api = { path, componentName: item.componentName, blob: 'b'.repeat(40), props: [] };
const links = [
	{ label: 'Check stock', href: '/?view=stock' },
	{ label: 'See batch', href: '/?page=batches' },
	{ label: 'See batches', href: '/?page=batches' },
	{ label: 'See suppliers', href: '/?page=suppliers' }
];
const row = { path, links, callbacks: [], shellControls: [] };
const key = 'candidate feedback';
const prior = { stage: 'navigation', path, reason: 'dynamic link value' };
const forged = {
	[key]: prior,
	candidateFeedback: 'FORGED',
	'navigation feedback': 'FORGED',
	'navigation examples': 'FORGED',
	navigationExamples: 'FORGED',
	source: 'FORGED',
	'ui-part-code': 'FORGED'
};
const reply = uiTestFiles(path, 'List');

function capture(patch: Record<string, unknown> = {}) {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === 'code-part')!;
	const caller = vi.fn(async (req: FactorySubscriptionRequest) => ({
		model: req.model,
		costUsd: 0,
		data: reply
	}));
	const bind = uiTestBinding([item]);
	const call = paidStepModel(
		{
			spec,
			caller,
			ledger: runLedger(spec),
			tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] },
			uiCodeFacts: (raw) => ({ ...bind(raw), 'target APIs': [api], navigation: [row], ...patch })
		},
		step
	);
	const run = async () => {
		const result = await call({
			prompt: 'FORGED',
			facts: { ...forged, 'wave-work': { order: ['List'], ...forged } }
		});
		expect(result).toEqual({ 'ui-part-code': JSON.stringify(reply) });
		expect(caller).toHaveBeenCalledOnce();
		const { prompt } = caller.mock.calls[0][0];
		const [instructions, serialized] = prompt.split('\n\nFacts:\n');
		return { prompt, instructions, facts: JSON.parse(serialized) };
	};
	return { run, caller };
}

it('prints separate literal anchors with exact labels and only page reloads', async () => {
	const { instructions, facts } = await capture().run();
	expect(facts.navigation).toEqual([row]);
	expect(instructions).toContain(
		[
			'Literal anchors for ' + path,
			'<a href="/?view=stock">Check stock</a>',
			'<a href="/?page=batches" data-sveltekit-reload>See batch</a>',
			'<a href="/?page=batches" data-sveltekit-reload>See batches</a>',
			'<a href="/?page=suppliers" data-sveltekit-reload>See suppliers</a>'
		].join('\n')
	);
	expect(instructions).toMatch(/no indexing/i);
	expect(instructions).toMatch(/no computed href/i);
	expect(instructions).toMatch(/no computed (?:data-sveltekit-)?reload/i);
	expect(instructions).toMatch(/no fallbacks/i);
});

it('ignores caller feedback and nested overrides even through a spreading binding', async () => {
	const { prompt, facts } = await capture().run();
	expect(facts).not.toHaveProperty(key);
	expect(prompt).not.toMatch(/FORGED|candidate feedback|dynamic link value/);
});

it('does not grant actions to an empty row', async () => {
	const { instructions } = await capture({ navigation: [{ ...row, links: [] }] }).run();
	expect(instructions).not.toContain('<a href=');
});

const reasons = [
	'dynamic link value',
	'unknown destination',
	'link label mismatch',
	'unknown stored destination',
	'unverified action',
	'unverified callback'
];
const moduleReasons = [
	'COMPILE_FAILED',
	'INVALID_MARKER',
	'DUPLICATE_MARKER',
	'MISSING_MARKER',
	'WRONG_PLACEMENT'
];
it.each([
	...reasons.map((reason) => ({ stage: 'navigation', path, reason })),
	...['invalid pinned fields', 'unsupported pinned field usage'].map((reason) => ({
		stage: 'fields',
		reason
	})),
	...moduleReasons.map((reason) => ({ stage: 'module', reason }))
])('projects only bounded $stage feedback for $reason', async (feedback) => {
	const { prompt, facts, instructions } = await capture({ [key]: feedback }).run();
	expect(facts[key]).toEqual(feedback);
	expect(prompt).not.toContain('FORGED');
	expect(instructions).toMatch(/candidate feedback/i);
	expect(instructions).toMatch(/complete.*bundle/i);
	expect(JSON.stringify(facts).match(/candidate feedback/g)).toHaveLength(1);
});

it.each([
	null,
	'dynamic link value',
	{ path, reason: prior.reason },
	{ ...prior, path: 'src/Missing.svelte' },
	{ ...prior, reason: 'dynamic link value: FORGED' },
	{ ...prior, candidate: 'FORGED' },
	{ ...prior, stage: 'fields', reason: 'invalid pinned fields' },
	{ stage: 'fields', reason: 'invalid pinned fields', fields: ['FORGED'] },
	{ stage: 'module', reason: 'COMPILE_FAILED', path },
	{ stage: 'module', reason: 'INVALID_TARGETS' },
	{ stage: 'module', reason: 'MISSING_MARKER\nFORGED' },
	{ stage: 'fields', reason: 'COMPILE_FAILED' },
	{ stage: 'eye', reason: 'COMPILE_FAILED' }
])('refuses malformed or out-of-scope trusted feedback before dispatch %#', async (feedback) => {
	const { run, caller } = capture({ [key]: feedback });
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(caller).not.toHaveBeenCalled();
});

it.each([undefined, [row]])(
	'requires both a navigation grant and a prepared file %#',
	async (navigation) => {
		const other = 'src/Another.svelte';
		const patch = navigation
			? {
					navigation: [{ ...row, path: other }],
					'target APIs': [{ ...api, path: other, componentName: 'Another' }],
					[key]: { ...prior, path: other }
				}
			: { navigation, [key]: prior };
		const { run, caller } = capture(patch);
		await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
		expect(caller).not.toHaveBeenCalled();
	}
);

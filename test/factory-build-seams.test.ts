import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import {
	buildFactoryTaskPrompt,
	outsideActionFamilies
} from '../src/commands/development-tooling/factory-command/factoryBuildJudge';
import { judgeFactoryStep } from '../src/commands/development-tooling/factory-command/factoryBuildRows';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import {
	museSubscription,
	repos as museRepos
} from './support/factories/factorySubscriptionFixture';
import { writeRelayFactory } from './support/factories/factoryRunFixture';

const repos = factoryRepos();
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	museRepos.cleanup();
	repos.cleanup();
});

const downstreamPart: FactoryPlannedPart = {
	unitId: 'u_requeue',
	stepId: 'requeue-blamed-children',
	name: 'RequeueBlamedChildren',
	unitKind: 'service',
	reuseMark: 'factory-specific',
	proof: 'unit',
	dependsOn: ['land-wave-parts'],
	designRowsCovered: [
		'step:requeue-blamed-children',
		'permission:git-push-build-branch',
		'permission:tracker-read'
	],
	contract: {
		responsibility: 'Requeue blamed children after landing wave parts.',
		inputs: ['landed-parts'],
		outputs: ['requeue-decision'],
		errors: ['REGISTRY_SETTLE_FAILED']
	},
	judgeRows: [
		{
			id: 'row-ok',
			lane: 'call',
			description: 'Accept valid landed-parts',
			scenario: 'success',
			checkMode: 'contract',
			expectedOutputFields: ['requeue-decision']
		}
	]
};

it('includes upstream output shapes in the coding prompt and catches object-vs-array seam mismatches in judgeFactoryStep (#1549)', async () => {
	const upstreamOutputs = {
		'landed-parts': { branch: 'build/x', commit: 'abc123', parts: [{ path: 'src/a.ts' }] }
	};
	const prompt = buildFactoryTaskPrompt(downstreamPart, {
		upstreamOutputs,
		outsideActions: []
	});
	expect(prompt).toContain('Upstream step outputs');
	expect(prompt).toContain('landed-parts (object)');

	// Code that passes its own array sample but rejects the real upstream object
	const strictArrayCode = `
export async function executeRequeueBlamedChildren(input: Record<string, unknown>) {
	const landed = input['landed-parts'];
	if (!Array.isArray(landed)) {
		const err = new Error('landed-parts must be an array') as Error & { code: string };
		err.code = 'REGISTRY_SETTLE_FAILED';
		throw err;
	}
	return { 'requeue-decision': { requeued: [] } };
}`;
	const failed = await judgeFactoryStep(downstreamPart, strictArrayCode, {
		samples: { 'row-ok': { 'landed-parts': [{ id: 'p1' }] } },
		upstreamOutputs,
		outsideActions: []
	});
	expect(failed.verdicts.find((v) => v.rowId === 'row-ok')?.passed).toBe(true);
	const seamVerdict = failed.verdicts.find((v) => v.rowId === '__upstream_seam__');
	expect(seamVerdict?.passed).toBe(false);
	expect(seamVerdict?.reason).toContain('Inter-step seam failure');

	// Code that accepts the upstream object passes both its own row and the seam check
	const seamSafeCode = `
export async function executeRequeueBlamedChildren(input: Record<string, unknown>) {
	const landed = input['landed-parts'];
	const items = Array.isArray(landed) ? landed : (landed && typeof landed === 'object' && Array.isArray((landed as { parts?: unknown[] }).parts) ? (landed as { parts: unknown[] }).parts : null);
	if (!items) {
		const err = new Error('landed-parts missing') as Error & { code: string };
		err.code = 'REGISTRY_SETTLE_FAILED';
		throw err;
	}
	return { 'requeue-decision': { requeued: [], count: items.length } };
}`;
	const passed = await judgeFactoryStep(downstreamPart, seamSafeCode, {
		samples: { 'row-ok': { 'landed-parts': [{ id: 'p1' }] } },
		upstreamOutputs,
		outsideActions: []
	});
	expect(passed.verdicts.every((v) => v.passed)).toBe(true);
	expect(passed.sampleOutputs).toEqual({ 'requeue-decision': { requeued: [], count: 1 } });
});

it('scopes outsideActionFamilies to factory.json step.outsideActions instead of leftover coverage rows (#1550)', () => {
	expect(outsideActionFamilies(downstreamPart)).toEqual(['git-push-build-branch', 'tracker-read']);
	expect(outsideActionFamilies(downstreamPart, ['git-push-build-branch'])).toEqual([
		'git-push-build-branch'
	]);
	expect(outsideActionFamilies(downstreamPart, [])).toEqual([]);
});

it('caps runFactory AI steps at muse-ember-1.1 with zero Claude calls and retries Muse schema errors (#1551)', async () => {
	const root = repos.make('factory-run-cap-');
	writeRelayFactory(root);
	const planPath = join(root, 'designs', 'factories', 'Relay', 'factory.json');
	const spec = JSON.parse(readFileSync(planPath, 'utf8'));
	const draft = spec.steps.find((s: { id: string }) => s.id === 'draft');
	// Simulate a legacy Claude-only step spec (like DesignFactory v2)
	draft.ai = {
		model: 'claude-sonnet-5-5',
		effort: 'high',
		spendCap: { perRunUsd: 0.5 }
	};
	writeFileSync(planPath, JSON.stringify(spec, null, '\t'));

	const muse = museSubscription(['not JSON', '{"draft":"ember draft after retry"}']);
	const receipt = await runFactory('Relay', {
		root,
		flow: 'main',
		outDir: 'out',
		inputs: { goal: 'Ship note', trackerItem: 'it-1' },
		env: { HARNESS_FACTORY_MAX_MODEL: 'muse-ember-1.1' },
		outsideAdapter: async () => ({ commit: 'def456' }),
		sleep: async () => undefined
	});

	expect(receipt.status).toBe('passed');
	const calls = muse.read('calls').trim().split('\n');
	expect(calls).toHaveLength(2);
	for (const args of calls) expect(args).toContain('exec --model muse-ember-1.1 ');
	expect(muse.read('input')).toContain('Previous output failed JSON schema validation.');
	expect(muse.read('other')).toBe('');
	expect(receipt).toMatchObject({ costUsd: 0, paidCalls: 0 });
});

it('omits undeclared mock flag from downstream step input and documents mock guard in prompt (#1562)', async () => {
	const { factoryStepInput } =
		await import('../src/commands/development-tooling/factory-command/factoryRunRunner');
	const withoutMock = factoryStepInput(
		{ mock: true, pageName: 'needs-you' },
		{ id: 'load-assets', kind: 'code', inputs: ['pageName'], outputs: ['assets'] },
		[]
	);
	expect('mock' in withoutMock).toBe(false);
	const withMock = factoryStepInput(
		{ mock: true, pageName: 'needs-you' },
		{ id: 'validate', kind: 'code', inputs: ['pageName', 'mock'], outputs: ['ok'] },
		[]
	);
	expect(withMock.mock).toBe(true);
	const prompt = buildFactoryTaskPrompt(downstreamPart);
	expect(prompt).toContain(
		'Never throw PAID_CALL_REFUSED_IN_MOCK merely because input.mock is true'
	);
});

it('aliases colon-annotated output keys (<name>: <desc> -> <name>) when merging step outputs (#1567)', async () => {
	const { mergeStepOutputs } =
		await import('../src/commands/development-tooling/factory-command/factoryRunRunner');
	const bag: Record<string, unknown> = {};
	mergeStepOutputs(bag, {
		'infer-data output: non-visual data and behaviour needs': { entities: ['item'] },
		'plain-key': 'ok'
	});
	expect(bag['infer-data output']).toEqual({ entities: ['item'] });
	expect(bag['infer-data output: non-visual data and behaviour needs']).toEqual({
		entities: ['item']
	});
	expect(bag['plain-key']).toBe('ok');
});

it.each([
	'designManifest',
	'approved page or module design manifest',
	'approvedPageOrModuleDesignManifest',
	'approvedManifest'
])(
	'refuses unsigned UI designs passed through %s before capture',
	async (key) => {
		const calls: string[] = [];
		const result = await runFactory('UIPlanFactory', {
			root: process.cwd(),
			outDir: repos.make('approval-'),
			flow: 'plan-ui',
			budgetUsd: 0.25,
			inputs: { 'target name': 'NeedsYou', 'budget USD': 0.25, [key]: 'manifest.json' },
			testActions: new Set([
				'tracker.read-review:read-review',
				'filesystem.read-design-manifest:read-design-manifest',
				'playwright.launch:launch'
			]),
			outsideAdapter: async (f) => {
				calls.push(f);
				if (f === 'tracker.read-review') return { content: 'Latest plan review item: none' };
				if (f === 'filesystem.read-design-manifest') return { content: '{}' };
				throw Error('unexpected capture');
			},
			modelCaller: vi.fn().mockRejectedValue(Error('unexpected model call'))
		});
		// The run got past a passing reference check, so the refusal below is the design approval.
		expect(result.steps.find((step) => step.stepId === 'check-factory-references')?.status).toBe(
			'passed'
		);
		expect(result.stoppedAt).toBe('load-and-capture');
		const failed = result.steps.find((step) => step.status === 'failed');
		expect(failed?.errorCode).toBe('DESIGN_NOT_APPROVED');
		expect(calls).toContain('filesystem.read-design-manifest');
		expect(calls).not.toContain('playwright.launch');
		expect(result.paidCalls).toBe(0);
		// The real reference check takes about 4 s on a busy NUC.
	},
	30_000
);

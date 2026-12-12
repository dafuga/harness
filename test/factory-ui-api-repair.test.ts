import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, expect, test, vi } from 'vitest';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import { uiBuildHost } from '../src/commands/development-tooling/factory-command/uiPlanHandoff';
import {
	rememberFailure,
	runCandidateFlow
} from '../src/commands/development-tooling/factory-command/uiCandidateRun';
import type { FactoryRunContext } from '../src/commands/development-tooling/factory-command/factoryRunRunner.types';
import { runLedger } from '../src/commands/development-tooling/factory-command/factoryRunModel';

const { check, tester } = vi.hoisted(() => ({ check: vi.fn(), tester: vi.fn() }));
vi.mock(
	'../src/commands/development-tooling/factory-command/factoryRunUiTargetApis',
	async (original) => ({
		...(await original<object>()),
		checkUiTargetApis: check
	})
);
vi.mock('../src/commands/development-tooling/factory-command/factoryRunAdapters', () => ({
	hostOutsideAdapter: () => tester
}));
const repos = factoryRepos();
const name = 'Panel';
const item = 'stock';
const part = 'summary';
const path = 'src/Panel.svelte';
const planPath = 'plans/plan.json';
const pinned =
	'<script lang="ts">let {rows=[]}:{rows:{title:string;count:number}[]}=$props();</script>';
const body = '<section data-part="summary">Inventory</section>';
const source = JSON.stringify({ files: [{ path, content: body }] });
const missing = { stage: 'api', path, prop: 'rows', reason: 'missing prop' };
const code = 'code-part';
const review = 'test-part-and-eye-review';
const flow = {
	name: 'build-approved-ui-page',
	steps: [code, 'run-module-unit-tests', review, 'land-wave']
};
const spec = { name: 'UIBuildFactory', steps: flow.steps.map((id) => ({ id })) };

afterEach(() => {
	vi.resetAllMocks();
	repos.cleanup();
});

function fixture() {
	const root = repos.make('ui-api-repair-');
	const section = {
		id: part,
		path,
		componentName: name,
		content: 'Show stock',
		sharedDependencies: []
	};
	const json = JSON.stringify({
		schemaVersion: 1,
		item,
		name,
		parts: [part],
		sections: [section],
		shared: []
	});
	const planSha256 = createHash('sha256').update(json).digest('hex');
	for (const dir of ['src', 'plans']) mkdirSync(join(root, dir));
	writeFileSync(join(root, planPath), json);
	writeFileSync(
		join(root, 'plans/parts-sheet.png'),
		PNG.sync.write(new PNG({ width: 8, height: 8, fill: true }))
	);
	writeFileSync(join(root, path), pinned + body);
	git(root, 'add', 'src', 'plans');
	git(root, 'commit', '-qm', 'chore: pin inventory panel');
	const planCommit = git(root, 'rev-parse', 'HEAD');
	const request = {
		name,
		item,
		planPath,
		planSha256,
		planCommit,
		from: item,
		'candidate feedback': missing
	};
	const host = uiBuildHost(root, join(root, 'out'), request);
	const prepared = [{ ...section, planSha256, part, target: path }];
	const facts = {
		'wave-work': [part],
		'prepared-targets': prepared,
		'judge-rows': prepared.map((r) => ({ ...r, status: 'pending-review' }))
	};
	host.onStepOutput('prepare-targets-and-judge', facts);
	const run = () =>
		host.outsideAdapter('part-tester', 'run', {
			part,
			target: path,
			'ui-part-code': 'FORGED',
			planCommit: 'FORGED'
		});
	return { host, run, facts, prepared, root, planCommit };
}

// Keep the real host, pinned Git reader and per-run budget. No model or render is permitted here.
async function exercise() {
	const { host, run, facts, prepared, root, planCommit } = fixture();
	const tally = { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] };
	const ctx: FactoryRunContext = {
		outsideAdapter: host.outsideAdapter,
		bag: {},
		tally,
		receipts: [],
		sleep: vi.fn(),
		paid: { spec, tally, ledger: runLedger(spec), caller: vi.fn() }
	};
	const feedback: unknown[] = [];
	const cfg = { mock: false, spec, root, stepsDir: root, outDir: root };
	const stoppedAt = await runCandidateFlow(cfg, ctx, flow, async ({ id }) => {
		const row = { stepId: id, attempts: 1, costUsd: 0, outputs: [] };
		if (id === code) {
			feedback.push(Reflect.get(host.uiCodeFacts(facts), 'candidate feedback'));
			host.onStepOutput(id, { 'ui-part-code': source });
		}
		if (id === review) {
			try {
				await run();
			} catch (error) {
				ctx.receipts.push(rememberFailure({ ...row, status: 'failed' }, error));
				return true;
			}
		}
		ctx.receipts.push({ ...row, status: 'passed' });
		return false;
	});
	expect(stoppedAt).toBe(review);
	expect(ctx.receipts.at(-1)).toMatchObject({ stepId: 'land-wave', status: 'skipped' });
	return {
		feedback,
		failed: ctx.receipts.filter((r) => r.status === 'failed'),
		root,
		prepared,
		planCommit
	};
}

test.each([
	missing,
	{ ...missing, reason: 'prop type mismatch' },
	{ ...missing, reason: 'prop optionality mismatch' },
	{ stage: 'api', path, reason: 'unexpected required prop' },
	{ stage: 'api', path, reason: 'unexpected optional prop' }
])('only checker-issued $reason enters the shared budget', async (mismatch) => {
	check.mockReturnValueOnce(mismatch).mockReturnValueOnce(missing);
	const { feedback, failed, root, prepared, planCommit } = await exercise();
	expect(feedback).toEqual([undefined, mismatch]);
	expect(check).toHaveBeenCalledTimes(2);
	expect(check).toHaveBeenCalledWith(root, planCommit, prepared, source);
	expect(tester).not.toHaveBeenCalled();
	expect(failed.map((r) => r.repairFeedback)).toEqual([mismatch, missing]);
	expect(failed.every((r) => !r.repaired)).toBe(true);
});

test.each([
	{ ...missing, path: 'src/Other.svelte' },
	{ ...missing, prop: 'untrusted' },
	{ ...missing, reason: 'PRIVATE' },
	{ ...missing, extra: 'PRIVATE' },
	null
])('invalid checker feedback fails closed %#', async (result) => {
	check.mockReturnValue(result);
	const { feedback, failed } = await exercise();
	expect(feedback).toEqual([undefined]);
	expect(failed[0].repairFeedback).toBeUndefined();
	expect(tester).not.toHaveBeenCalled();
});

test.each(['reader', 'tester'])(
	'a copied %s exception never opens the repair window',
	async (stage) => {
		const fake = Object.assign(
			Error('Generated target does not preserve its pinned component API.'),
			{ code: 'PART_REVIEW_FAILED', ...missing }
		);
		if (stage === 'reader')
			check.mockImplementation(() => {
				throw fake;
			});
		tester.mockRejectedValue(fake);
		const { feedback, failed } = await exercise();
		expect(feedback).toEqual([undefined]);
		expect(failed[0].repairFeedback).toBeUndefined();
		expect(tester).toHaveBeenCalledTimes(stage === 'tester' ? 1 : 0);
	}
);

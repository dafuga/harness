import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import type { FactoryRunOptions } from '../../../src/commands/development-tooling/factory-command/factoryRun.types';
import { executePollTrackerForApproval } from './steps/poll-tracker-for-approval/poll-tracker-for-approval';

const request = {
	'page-name': 'Synthetic',
	'canvas-name': 'Proof-Canvas',
	'tracker-item': 'fixture-42',
	'budget-usd': 1
};
const follow = 'follow-approval-handoff';
const commit = '3f2a9c1e7b';
const paths = [
	'run.json',
	'design/proof-canvas.html',
	...['desktop', 'tablet', 'phone'].map((device) => 'design/proof-canvas-' + device + '.html')
];

async function replay(
	inputs = {},
	options: Pick<FactoryRunOptions, 'flow' | 'testActions' | 'outsideAdapter' | 'fixture'> = {}
) {
	const outDir = mkdtempSync(join(tmpdir(), 'design-handoff-'));
	const output: Record<string, unknown> = {};
	const forbidden = vi.fn(async (): Promise<never> => {
		throw new Error('unexpected live dependency');
	});
	try {
		const receipt = await runFactory('UIDesignFactory', {
			outDir,
			flow: follow,
			outsideAdapter: forbidden,
			...options,
			mock: true,
			env: {},
			modelCaller: forbidden,
			inputs: { ...request, ...inputs },
			onStepOutput: (_, result) => Object.assign(output, result)
		});
		expect(forbidden).not.toHaveBeenCalled();
		expect(receipt).toMatchObject({ mode: 'mock', paidCalls: 0, costUsd: 0 });
		expect(receipt.actions.every((action) => action.mock)).toBe(true);
		expect(JSON.parse(readFileSync(receipt.receiptPath, 'utf8'))).toEqual(receipt);
		return { receipt, output };
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
}

test('follow publishes exactly the saved canvas and hands off its pinned commit', async () => {
	const { receipt, output } = await replay();
	expect(receipt.status).toBe('passed');
	const writes = receipt.actions.filter((a) => a.action === 'fs:write');
	expect(writes.map((a) => a.request.path)).toEqual(paths);
	const publish = receipt.actions.filter((a) => a.stepId === 'publish-design');
	expect(publish.map((a) => a.action)).toEqual(['git:commit', 'git:push', 'tracker:write']);
	expect(receipt.actions.indexOf(writes[4])).toBeLessThan(receipt.actions.indexOf(publish[0]));
	expect(publish[0].request.paths).toEqual(paths);
	const ref = 'design/proof-canvas-' + commit;
	expect(publish[1].request).toEqual({ ref, remote: 'origin' });
	expect(publish[2].request).toMatchObject({
		item: 'fixture-42',
		body: expect.stringContaining(ref)
	});
	const saved = JSON.parse(String(writes[0].request.content));
	expect(saved).toMatchObject({
		'page-name': 'Synthetic',
		'canvas-name': 'Proof-Canvas',
		'artifact-paths': paths,
		mock: true,
		'self-check-status': 'clean',
		'revised-html': writes[1].request.content
	});
	expect(output['run-json']).toEqual({ ...saved, serialized: JSON.stringify(saved) });
	expect(output).toMatchObject({
		'published-design': ref,
		'published-commit': commit,
		'review-outcome': { approved: true, 'published-commit': commit, 'handoff-to': 'plan-and-build' }
	});
});

test('local follow never requests review or treats no-publish as a commit', async () => {
	const { receipt, output } = await replay({ 'no-publish': true });
	expect(receipt.status).toBe('passed');
	expect(
		receipt.actions.filter((a) =>
			['publish-design', 'poll-tracker-for-approval'].includes(a.stepId)
		)
	).toEqual([]);
	expect(output).toMatchObject({
		'published-design': 'local:proof-canvas',
		'published-commit': 'no-publish',
		'review-outcome': { state: 'awaiting-review', approved: false, attempts: 0, 'handoff-to': null }
	});
}, 10000);

test.each([
	['paid-call-needed', true, 'PAID_CALL_REFUSED_IN_MOCK'],
	['page-name', '', 'INVALID_REQUEST'],
	['budget-usd', 500, 'BUDGET_CAP_HIT']
] as const)('rejects invalid %s before any mock action', async (key, value, errorCode) => {
	const { receipt } = await replay({ [key]: value });
	expect(receipt).toMatchObject({
		status: 'failed',
		stoppedAt: 'validate-request',
		actions: [],
		modelCalls: 0
	});
	expect(receipt.steps[0].errorCode).toBe(errorCode);
});

test('a refused write stops the main flow before any publication', async () => {
	const { receipt, output } = await replay(
		{},
		{
			flow: 'main-design-and-publish',
			testActions: new Set(['fs:write']),
			outsideAdapter: async (_, __, req) => ({ ok: req.path !== paths[2], path: req.path })
		}
	);
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: 'save-run-json' });
	expect(receipt.steps.find((step) => step.stepId === 'publish-design')?.status).toBe('skipped');
	expect(output).not.toHaveProperty('run-json');
	expect(receipt.actions.at(-1)?.request.path).toBe(paths[2]);
});

test('a refused push never announces success or polls for approval', async () => {
	const { receipt, output } = await replay(
		{},
		{
			testActions: new Set(['git:push']),
			outsideAdapter: async () => ({ ok: false })
		}
	);
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: 'publish-design' });
	expect(receipt.steps.find((step) => step.stepId === 'publish-design')?.errorCode).toBe(
		'PUBLISH_FAILED'
	);
	expect(receipt.steps.at(-1)?.status).toBe('skipped');
	expect(output).not.toHaveProperty('published-commit');
});

test.each([
	'Pinned: Approve',
	'Pinned: Approve ' + commit + 'abc',
	'Approve ' + commit,
	'Pinned: do not approve ' + commit,
	'Status: existing-approved. Pinned: Approve deadbeef',
	'Pinned: Approve deadbeef\nPublished ' + commit
])('does not hand off on %s', async (content) => {
	vi.useFakeTimers();
	try {
		const pending = executePollTrackerForApproval(
			{
				'published-commit': commit,
				'tracker-item': 'fixture-42',
				'validated-request': request
			},
			{ tracker: async () => ({ content }) }
		);
		await vi.runAllTimersAsync();
		expect(await pending).toMatchObject({
			'review-outcome': {
				state: 'awaiting-review',
				attempts: 3,
				approved: false,
				'handoff-to': null
			}
		});
	} finally {
		vi.useRealTimers();
	}
});

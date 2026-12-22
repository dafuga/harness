import { expect, test } from 'vitest';
import { appGate } from '../../../src/utils/development-tooling/appBuild';
test('an absent layout reference blocks a live run before model or landing', () => {
	const { blockers } = appGate(process.cwd(), ['PlansPage'], () => {
		throw Error('missing crop');
	});
	expect(blockers.some((s) => s.includes('AppShell-plans-default-phone'))).toBe(true);
});
test('a state the plan names as missing does not block the build and is listed', () => {
	const asked: string[] = [];
	const gate = appGate(process.cwd(), ['HomePage'], (_root, shot) => {
		asked.push(shot.id);
		return {} as never;
	});
	const names = [...gate.notInPrototype, ...gate.notApplicable].map((row) => row.id);
	expect(names).toContain('component-AppShell-home-busy-phone');
	expect(names).toContain('page-HomePage-busy-phone');
	expect(asked).toContain('page-HomePage-default-phone');
	expect(asked.filter((id) => names.includes(id))).toEqual([]);
	expect(gate.pendingReferences.filter((id) => names.includes(id))).toEqual([]);
});
test('pages without an approved build reference build against the prototype crops', () => {
	const gate = appGate(
		process.cwd(),
		['PlansPage'],
		() => ({}) as never,
		() => undefined
	);
	expect(gate.blockers).toEqual([]);
	expect(gate.pendingReferences).toContain('page-PlansPage-default-phone');
	expect(gate.pendingReferences).toContain('component-AppShell-plans-default-desktop');
});
import { mkdtempSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	activeAppReview,
	appReview,
	reviewAppRound,
	exportProposals
} from '../../../src/utils/development-tooling/appBuildWorker';
import { readReference } from '../../../scripts/shared-checks/checkUnitReferences';
import { approvedBuild } from '../../../scripts/shared-checks/checkUnitBuildReference';

test('first passing render proposes exact bytes without approving or publishing a failing render', () => {
	const dir = mkdtempSync(join(tmpdir(), 'app-proposal-'));
	try {
		const review = appReview(process.cwd(), ['PlansPage'], dir, dir);
		const shot = review.shots.get('page-PlansPage-default-phone')!;
		const ref = readReference(process.cwd(), shot);
		const round = (passed: boolean) =>
			activeAppReview.run(review, () =>
				reviewAppRound(
					[{ cropId: shot.id, referenceSha256: ref.sha256, passed }],
					new Map([[shot.id, { bytes: ref.image }]]),
					dir
				)
			);
		round(false);
		expect(readdirSync(dir)).toEqual([]);
		round(true);
		const batch = exportProposals(review);
		expect(batch.count).toBe(1);
		const [record] = JSON.parse(readFileSync(batch.file!, 'utf8'));
		expect(record).toMatchObject({
			id: shot.id,
			actual: ref.image.toString('base64'),
			build: { previous: null, match: 100 }
		});
		expect(approvedBuild(shot.id, dir)).toBeUndefined();
		round(false);
		expect(exportProposals(review).count).toBe(0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 15000);

test('an app worker forwards only the original pending request, never an approval', async () => {
	const { packAppShot, receiveAppShot } =
		await import('../../../src/utils/development-tooling/appBuildWorker');
	const dir = mkdtempSync(join(tmpdir(), 'app-peer-'));
	try {
		const worker = appReview(process.cwd(), ['PlansPage'], dir, join(dir, 'worker'));
		const client = appReview(process.cwd(), ['PlansPage'], dir, join(dir, 'client'));
		const id = 'page-PlansPage-default-phone',
			shot = worker.shots.get(id)!;
		const ref = readReference(process.cwd(), shot);
		activeAppReview.run(worker, () =>
			reviewAppRound(
				[{ cropId: id, passed: true, referenceSha256: ref.sha256 }],
				new Map([[id, { bytes: ref.image }]]),
				dir
			)
		);
		const row = {
			id,
			proposalKey: worker.keys.get(id),
			designPassed: true,
			buildProposed: true,
			buildPassed: false,
			match: 100,
			elapsedMs: 1
		};
		const [wire] = JSON.parse(packAppShot(JSON.stringify(row), worker.dir));
		activeAppReview.run(client, () => {
			expect(() => receiveAppShot({ ...wire, proposal: wire.proposal + ' ' })).toThrow(
				'mismatched'
			);
			expect(receiveAppShot(wire)).toEqual(row);
		});
		expect(exportProposals(client).count).toBe(1);
		expect(approvedBuild(id, client.dir)).toBeUndefined();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 15000);

import { vi } from 'vitest';
import { Command } from 'commander';
import { registerAppBuild } from '../../../src/utils/development-tooling/appBuild';
import * as pool from '../../../scripts/shared-checks/checkUnitClient';
import * as history from '../../../scripts/shared-checks/checkUnitHistory';
import * as testRuns from '../../../scripts/shared-checks/TestFactory.testRuns';

test('one page uses the warm pool capacity and only its page and layout screenshots', async () => {
	const out = mkdtempSync(join(tmpdir(), 'verify-page-'));
	try {
		const memory = async () => ({
			memoryPressure: 'normal',
			memoryAvailableBytes: 24 * 2 ** 30,
			memoryTotalBytes: 32 * 2 ** 30
		});
		// Mocked results stay here: no earlier ones are read and none reach the checkout.
		const state = history.branchState(process.cwd());
		vi.spyOn(history, 'branchState').mockReturnValue({ ...state, home: join(out, 'results') });
		vi.spyOn(history, 'recordSelection').mockImplementation(() => {});
		vi.spyOn(testRuns, 'recordRun').mockImplementation(() => {});
		vi.spyOn(pool, 'poolCall').mockImplementation(async (_, pin) =>
			JSON.stringify({ pin, trial: false, ready: 4, slots: 4 })
		);
		const run = vi
			.spyOn(pool, 'runJobs')
			.mockImplementation(async (_, __, jobs) =>
				jobs.map(({ id }) => ({ id, elapsedMs: 1, designPassed: true, buildPassed: true }))
			);
		const print = vi.spyOn(console, 'log').mockImplementation(() => {});
		const cli = new Command();
		registerAppBuild(cli, memory);
		await cli.parseAsync(
			['app', 'HarnessHub', '--verify-only', '--pages', 'PlansPage', '--out', out],
			{ from: 'user' }
		);
		expect(run).toHaveBeenCalledTimes(1);
		const [, , jobs, , limit] = run.mock.calls[0];
		expect(jobs.length).toBeGreaterThan(4);
		expect(
			jobs.every(
				(j) => j.shot?.route === 'plans' && ['PlansPage', 'AppShell'].includes(j.shot.part)
			)
		).toBe(true);
		expect(Math.min(limit ?? Infinity, 4)).toBe(4);
		const { timing } = JSON.parse(print.mock.calls.at(-1)![0]);
		expect(timing.phases.pool).toEqual(expect.any(Number));
		expect(timing.phases.capture).toEqual(expect.any(Number));
	} finally {
		vi.restoreAllMocks();
		rmSync(out, { recursive: true, force: true });
	}
}, 15000);

import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
	createCandidateQueue,
	handleCandidateRequest,
	settleCandidateResult
} from '../../../scripts/shared-checks/checkUnitCandidate';

test.each([true, false])(
	'candidate renders use bounded slots, preserve order and propagate failure (success=%s)',
	async (success) => {
		const queue = createCandidateQueue();
		const crops = Array.from({ length: 8 }, (_, i) => ({
			id: 'shot-' + i,
			part: 'PlansPage',
			kind: 'page',
			state: 'default',
			viewport: i % 2 ? 'phone' : 'desktop'
		}));
		const request = Readable.from([
			JSON.stringify({ part: 'PlansPage', modules: [['/', 'hello']], crops })
		]) as IncomingMessage;
		const response = { writeHead: vi.fn(), end: vi.fn() };
		let count = 0;
		const wake = () =>
			globalThis.queueMicrotask(() => {
				const jobs = queue.pending.splice(0).reverse();
				count += jobs.length;
				for (const job of jobs)
					settleCandidateResult(queue, {
						id: job.id,
						elapsedMs: 10,
						...(!success && job === jobs[0]
							? { error: 'render failed' }
							: {
									shots: job.crops.map((c) => ({
										cropId: c.id,
										state: c.state,
										viewport: c.viewport,
										bytes: 'a',
										width: 1,
										height: 1
									}))
								})
					});
			});
		await handleCandidateRequest(request, response as unknown as ServerResponse, queue, wake, 4);
		expect(count).toBe(4);
		expect(queue.waiting.size).toBe(0);
		const result = JSON.parse(response.end.mock.calls[0][0]);
		if (success)
			expect(result.shots.map((s: { cropId: string }) => s.cropId)).toEqual(crops.map((c) => c.id));
		else {
			expect(result.error).toBe('render failed');
			expect(result.shots).toBeUndefined();
		}
	}
);

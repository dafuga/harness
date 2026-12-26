import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { baselineJobs } from '../scripts/shared-checks/checkUnitBaseline';
import { needsBaseline, regressionGate } from '../scripts/shared-checks/checkUnitGate';
import type { Receipt, UnitJob } from '../scripts/shared-checks/checkUnitProtocol.types';
import {
	carryScores,
	readScores,
	recordScores,
	scoreHost,
	toScore,
	TreeScores
} from '../scripts/shared-checks/checkUnitScores';
import { stopPool } from '../scripts/shared-checks/checkUnitSupervisor';

const homes: string[] = [];
afterEach(() => {
	for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

test('base comparisons follow the broker catalog even after the checkout changes', () => {
	const root = mkdtempSync(join(tmpdir(), 'baseline-catalog-'));
	homes.push(root);
	const dir = join(root, 'scripts/shared-checks');
	mkdirSync(dir, { recursive: true });
	const shared = shot('Shared');
	const added = shot('LabelOverlayToggle');
	const ids = [shared.id, added.id];
	const publish = (jobs: UnitJob[]) =>
		writeFileSync(
			join(dir, 'checkUnitJobs.ts'),
			`export const unitJobs = () => ${JSON.stringify(jobs)};`
		);
	publish([shared, shot('Unrequested')]);
	expect([...baselineJobs(root, ids).values()]).toEqual([shared]);
	publish([shared, added]);
	expect([...baselineJobs(root, ids).values()]).toEqual([shared, added]);
});

function shot(part: string, state = 'default'): UnitJob {
	const id = 'page-' + part + '-' + state + '-phone';
	return {
		id,
		files: [],
		shot: { id, part, kind: 'page', route: 'plans', state, viewport: 'phone' }
	};
}
const design = (job: UnitJob, match: number, host?: string): Receipt => ({
	id: job.id,
	elapsedMs: 1,
	match,
	host,
	designPassed: match >= 90,
	error: match >= 90 ? undefined : 'Prototype target not reached'
});
const gate = (job: UnitJob, now: Receipt, before?: Receipt, targets: string[] = []) =>
	regressionGate([job], [now], new TreeScores(before ? [toScore(before)] : []), new Set(targets));

test('a page already below target on main is reported and does not block', () => {
	const page = shot('AgentsPage');
	const result = gate(page, design(page, 80.9), design(page, 81));
	expect(result.passed).toBe(true);
	expect(result.known).toEqual([
		{ id: page.id, reason: 'Prototype target not reached', match: 80.9, baseMatch: 81 }
	]);
});

test('a real drop, a lost pass and a broken capture all block', () => {
	const page = shot('AgentsPage');
	expect(gate(page, design(page, 80.98), design(page, 82.27)).blocking[0]?.reason).toContain(
		'lower than main'
	);
	expect(gate(page, design(page, 89.9), design(page, 90.1)).passed).toBe(false);
	expect(gate(page, design(page, 92), design(page, 98)).passed).toBe(false);
	const crashed = { id: page.id, elapsedMs: 1, error: 'Error: Browser error' };
	expect(gate(page, crashed, design(page, 60)).passed).toBe(false);
	expect(gate(page, crashed).passed).toBe(false);
	expect(gate(page, crashed, crashed).passed).toBe(true);
});

test('a targeted part must reach its design target even when main was worse', () => {
	const page = shot('PlansPage');
	const targets = ['PlansPage'];
	expect(gate(page, design(page, 89), design(page, 40), targets).passed).toBe(false);
	expect(gate(page, design(page, 90), design(page, 95), targets).passed).toBe(true);
	expect(needsBaseline(design(page, 89), page, new Set(targets))).toBe(false);
	const missing = { id: page.id, elapsedMs: 1, error: 'Error: Missing prototype reference x' };
	expect(gate(page, missing, undefined, targets).blocking).toHaveLength(1);
});

test('code failures block unless the base commit fails the same unit', () => {
	const job: UnitJob = { id: 'vitest:test/a.test.ts', testFile: 'test/a.test.ts', files: [] };
	const failed = { id: job.id, elapsedMs: 1, error: 'Vitest failed: a' };
	expect(gate(job, failed).passed).toBe(false);
	expect(gate(job, failed, { id: job.id, elapsedMs: 1 }).passed).toBe(false);
	expect(gate(job, failed, failed).passed).toBe(true);
	expect(needsBaseline({ id: job.id, elapsedMs: 1 }, job, new Set())).toBe(false);
	expect(regressionGate([job], [], new TreeScores()).blocking[0]?.reason).toContain('No result');
});

test('scores only compare results from the same computer', () => {
	const page = shot('AgentsPage');
	const linux = design(page, 70, 'another-computer');
	const scores = new TreeScores([toScore(linux), toScore(design(page, 85))]);
	expect(regressionGate([page], [design(page, 69.9, 'another-computer')], scores).passed).toBe(
		true
	);
	expect(regressionGate([page], [design(page, 70)], scores).passed).toBe(false);
	expect(scoreHost({}, { GITHUB_ACTIONS: 'true' })).toBe('github-' + process.platform);
});

test('unaffected units keep their base score and fresh results replace older ones', () => {
	const home = mkdtempSync(join(tmpdir(), 'unit-scores-'));
	homes.push(home);
	const [base, head] = ['1'.repeat(40), '2'.repeat(40)];
	const [kept, changed] = [shot('HomePage'), shot('PlansPage')];
	const clock = vi.spyOn(Date, 'now');
	clock.mockReturnValue(1000);
	recordScores(home, base, [design(kept, 91), design(changed, 50)].map(toScore));
	clock.mockReturnValue(2000);
	recordScores(home, head, [toScore(design(changed, 60))]);
	carryScores(home, { base, head }, new Set([changed.id]));
	const host = scoreHost({});
	expect(readScores(home, head).get(kept.id, host)?.match).toBe(91);
	expect(readScores(home, head).get(changed.id, host)?.match).toBe(60);
	clock.mockReturnValue(3000);
	recordScores(home, head, [toScore(design(changed, 95))]);
	expect(readScores(home, head).get(changed.id, host)?.match).toBe(95);
	expect(readScores(home, '../escape').rows()).toEqual([]);
	clock.mockRestore();
});

test('a pool that ignores the stop signal is killed after its grace period', async () => {
	const signals: (string | undefined)[] = [];
	let exit: () => void = () => {};
	const exited = new Promise<void>((resolve) => {
		exit = resolve;
	});
	await stopPool(
		{
			exited,
			kill: (signal) => {
				signals.push(signal);
				if (signal === 'SIGKILL') exit();
			}
		},
		10
	);
	expect(signals).toEqual([undefined, 'SIGKILL']);
});

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	forgetVerdict,
	judgeVerdict
} from '../../../src/commands/development-tooling/build-command/buildJudge';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type {
	BuildJudge,
	BuildPart
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { createTempDirectory } from '../../support/temporary';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

/** The part before a later round of its build: the round before left its code row on the receipt. */
const part = {
	...{ component: 'SegmentedControl', image: 'shared-3.png' },
	stages: [{ stage: 'code', step: 'haiku-write-1', result: 'fail', cause: 'code' }]
} as BuildPart;
const built = '/builds/part-tester/HubWorkDialog/run-1/shared-3.built-191x29.png';
const click = {
	...{ row: 'e201', check: 'interact', viewport: '1440x960' },
	expected: 'button "By project" changes its state when it is clicked',
	seen: 'its state stays "false" and its picture is the same after a click'
};
const failed = {
	...{ part: 'SegmentedControl', kind: 'component', target: 'SegmentedControl.svelte' },
	...{ verdict: 'fail', rows: 2, failures: [click], notes: [], screenshots: [] },
	picture: { crop: 'output/build-plans/HubWorkDialog/run-1/shared-3.png', built }
};
const hash = 'ab12'.repeat(16);

test('a failed verdict is kept for the next round when its report is dropped; a passed one is not', async () => {
	const out = await createTempDirectory('last-verdict-');
	try {
		const judge: BuildJudge = { rows: 'part-rows.json', hash, out };
		const [report, last] = [join(out, 'shared-3.json'), join(out, 'shared-3.last.md')];
		await writeFile(report, JSON.stringify(failed));
		await forgetVerdict(judge, part);
		expect(existsSync(report)).toBe(false);
		expect(existsSync(last)).toBe(true);
		const kept = await readFile(last, 'utf8');
		expect(kept).toContain(
			`- e201 [interact 1440x960] expected: ${click.expected}; seen: ${click.seen}`
		);
		expect(kept).toContain(built);
		// A round that died before its check leaves no report: the last verdict still stands.
		await forgetVerdict(judge, part);
		expect(existsSync(last)).toBe(true);
		await writeFile(report, JSON.stringify({ ...failed, verdict: 'pass', failures: [] }));
		await forgetVerdict(judge, part);
		expect(existsSync(last)).toBe(false);
	} finally {
		await rm(out, { recursive: true, force: true });
	}
});

test('before the first round of a part in a build, what another build left is dropped, not kept', async () => {
	const out = await createTempDirectory('last-verdict-');
	try {
		const judge: BuildJudge = { rows: 'part-rows.json', hash, out };
		const [report, last] = [join(out, 'shared-3.json'), join(out, 'shared-3.last.md')];
		// Another build of the plan run failed the part twice: its last report and the one it kept.
		await writeFile(report, JSON.stringify(failed));
		await writeFile(last, 'The last round of this part did not pass the shared tester.\n');
		await forgetVerdict(judge, { ...part, stages: [] });
		expect([existsSync(report), existsSync(last)]).toEqual([false, false]);
	} finally {
		await rm(out, { recursive: true, force: true });
	}
});

/** A build of the fixture plan under its own tracker item, as every build of a plan run has. */
const buildOf = (item: string): LiveReceipt =>
	JSON.parse(JSON.stringify(receiptFixture()).replaceAll('zv81my49pj', item));

/** A worker whose login is lost: it takes no turn and the build stops with the step unspent. */
const lostLogin = { status: 'failed', error: 'Invalid API key · Please run /login', costUsd: 0 };
/** A worker whose part the shared tester failed in both of its judged turns. */
const failedCheck = { status: 'failed', error: 'Declared task check failed after 2 rounds.' };

/**
 * One run of a build (`harness build page`, or `build continue` of the same receipt) over the
 * tester folder `out`, with the real keeping of verdicts. Each round of the Pill fails the shared
 * tester, which leaves a report naming the run and the round; `lost` is the round that finds no
 * login instead. Gives what each round's worker found kept when it started: whose verdict, or none.
 */
async function rounds(out: string, receipt: LiveReceipt, name: string, lost?: number) {
	const plan = buildPlanFixture();
	const judge: BuildJudge = { rows: `${plan.folder}/part-rows.json`, hash, out };
	const parts = [...plan.main, ...plan.shared].map((one) => ({ part: one.name, rows: [] }));
	const fixed: BuildRows = { parts, page: [] };
	const [report, last] = [join(out, 'shared-1.json'), join(out, 'shared-1.last.md')];
	const found: string[] = [];
	const fake = fakePorts((module, round) => {
		if (module !== 'hub.Pill') return {};
		const kept = existsSync(last) ? readFileSync(last, 'utf8') : 'none';
		found.push(/seen: by (\w+ \d)/.exec(kept)?.[1] ?? kept);
		if (round === lost) return { ...lostLogin, checkPassed: false };
		const seen = `by ${name} ${round}`;
		writeFileSync(
			report,
			JSON.stringify({ ...failed, part: 'Pill', failures: [{ ...click, seen }] })
		);
		return { ...failedCheck, checkPassed: false, turns: 2 };
	});
	fake.ports.judge = async () => judge;
	fake.ports.source = async (path) => (path === judge.rows ? JSON.stringify(fixed) : undefined);
	fake.ports.forget = forgetVerdict;
	fake.ports.verdict = judgeVerdict;
	await runTaskBuild(receipt, plan, fake.ports, async () => undefined);
	return found;
}

describe('the kept verdict of a part belongs to the build that wrote it', () => {
	test('a first round starts without the verdict another build of the same plan run kept', async () => {
		const out = await createTempDirectory('last-verdict-builds-');
		try {
			// Build 3 of HubWorkDialog failed SegmentedControl in all three rounds; build 4 (item
			// 1ye21rp7gq) ran in the same checkout on the same plan run, so on the same tester folder.
			expect(await rounds(out, buildOf('0zk96dmeef'), 'third')).toEqual([
				'none',
				'third 1',
				'third 2'
			]);
			// Its first round read third 3, with a row the tester no longer reported.
			expect(await rounds(out, buildOf('1ye21rp7gq'), 'fourth')).toEqual([
				'none',
				'fourth 1',
				'fourth 2'
			]);
		} finally {
			await rm(out, { recursive: true, force: true });
		}
	});

	test('a continued build still reads the verdict its own last round left', async () => {
		const out = await createTempDirectory('last-verdict-builds-');
		try {
			const receipt = buildOf('1ye21rp7gq');
			// Round 2 finds no login: the build stops there and `build continue` runs the round again.
			expect(await rounds(out, receipt, 'fourth', 2)).toEqual(['none', 'fourth 1']);
			expect(await rounds(out, receipt, 'continued')).toEqual(['fourth 1', 'continued 1']);
		} finally {
			await rm(out, { recursive: true, force: true });
		}
	});
});

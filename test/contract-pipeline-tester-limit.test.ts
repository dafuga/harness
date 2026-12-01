import { expect, test } from 'vitest';
import { repairText } from '../scripts/contract-pipeline/stepImplementPrompts';
import { checkScore, repairable } from '../scripts/contract-pipeline/stepScore';
import {
	judge,
	stoppedTwiceNote,
	testerLimitMs,
	testerVerdicts
} from '../scripts/contract-pipeline/stepTester';
import type { TesterRun } from '../scripts/contract-pipeline/stepTester.types';

test('one tester run is held to 60 seconds unless the environment names another limit', () => {
	expect(testerLimitMs({})).toBe(60_000);
	expect(testerLimitMs({ HARNESS_STEP_TESTER_SECONDS: '20' })).toBe(20_000);
	expect(testerLimitMs({ HARNESS_STEP_TESTER_SECONDS: 'soon' })).toBe(60_000);
	expect(testerLimitMs({ HARNESS_STEP_TESTER_SECONDS: '0' })).toBe(60_000);
});

const unit = 'cli.function.sum';
const rows = [
	{ caseId: 'a', title: 'Row a' },
	{ caseId: 'b', title: 'Row b' }
];
const stopped: TesterRun = { stopped: true, error: 'Stopped after 60 s without verdicts. ' };
const proven = (caseId: string) => ({ caseId, verdict: 'proven' as const, reason: '' });

/** Stands in for the tester process: each call gives the next scripted run and is counted. */
function fakeTester(script: TesterRun[]) {
	const calls: string[][] = [];
	const tester = (...call: string[]) => {
		calls.push(call);
		return script[Math.min(calls.length, script.length) - 1];
	};
	return { tester, calls };
}

/** Judge the two rows with a scripted tester and no frozen test; no process is started. */
function judged(script: TesterRun[]) {
	const { tester, calls } = fakeTester(script);
	const options = { task: { module: { id: unit } }, cwd: '/nowhere', tester };
	const run = judge(options as unknown as Parameters<typeof judge>[0], 'tasks', rows);
	return { ...run, calls };
}

test('a tester run stopped at its limit is run once more and the verdicts of that run are used', () => {
	const refused = { caseId: 'b', verdict: 'refused' as const, reason: 'got 1', stage: 'assertion' };
	const { result, judged: who, calls } = judged([stopped, { rows: [proven('a'), refused] }]);
	expect(calls).toEqual([
		['/nowhere', 'tasks', unit],
		['/nowhere', 'tasks', unit]
	]);
	expect(result.outcomes).toMatchObject([
		{ name: 'Row a #a', ok: true },
		{ name: 'Row b #b', ok: false, cause: 'code', diagnostic: 'refused at assertion: got 1' }
	]);
	expect(result.outcomes.some((outcome) => outcome.timedOut)).toBe(false);
	expect(who).toEqual({ tester: 2, fallback: [], undecided: [] });
	expect(checkScore(result.outcomes)).toMatchObject({ decided: 2, decidedPassed: 1, timedOut: 0 });
});

test('a tester run stopped at its limit twice fails every check as code, counted as timed out', () => {
	// A third run would give verdicts: it is never asked for.
	const { result, judged: who, calls } = judged([stopped, stopped, { rows: [proven('a')] }]);
	expect(calls).toHaveLength(2);
	const note = stoppedTwiceNote();
	expect(stoppedTwiceNote(60_000)).toBe(
		'timeout: the tester run was stopped at its 60 s limit twice without verdicts; most likely the new code never finishes.'
	);
	expect(stoppedTwiceNote(20_000)).toContain('its 20 s limit twice');
	expect(result.outcomes).toMatchObject([
		{ name: 'Row a #a', ok: false, cause: 'code', diagnostic: note, timedOut: true },
		{ name: 'Row b #b', ok: false, cause: 'code', diagnostic: note, timedOut: true }
	]);
	expect(result.failed).toHaveLength(2);
	// Not undecided: the checks go back to the implementer with the note, and the score shows them.
	expect(who).toEqual({ tester: 0, fallback: [], undecided: [] });
	expect(result.failed.every(repairable)).toBe(true);
	expect(repairText(result.failed, { judge: new Map(), fallback: [] })).toContain(
		'CHECK Row a #a\nCHECK AS WRITTEN:\n{"caseId":"a","title":"Row a"}\nRESULT:\n' + note
	);
	expect(checkScore(result.outcomes)).toEqual({
		decided: 2,
		decidedPassed: 0,
		passOfDecided: false,
		failedCauses: { code: 2, undecided: 0, check: 0 },
		timedOut: 2
	});
});

test('a tester run that failed without being stopped is not run again and stays undecided', () => {
	const { result, judged: who, calls } = judged([{ stopped: false, error: 'SyntaxError: no' }]);
	expect(calls).toHaveLength(1);
	expect(result.outcomes).toMatchObject([
		{
			ok: false,
			cause: 'undecided',
			diagnostic: 'undecided: The shared tester did not run: SyntaxError: no'
		},
		{ ok: false, cause: 'undecided' }
	]);
	expect(who).toEqual({ tester: 0, fallback: [], undecided: ['a', 'b'] });
	expect(checkScore(result.outcomes)).toMatchObject({ decided: 0, timedOut: 0 });
	// A run that gives verdicts the first time is the only run.
	expect(judged([{ rows: [proven('a'), proven('b')] }, stopped]).calls).toHaveLength(1);
});

test('the second run stands whatever it gives', () => {
	const failed: TesterRun = { stopped: false, error: 'crashed' };
	const run = (script: TesterRun[]) =>
		testerVerdicts('/nowhere', 'tasks', unit, fakeTester(script).tester);
	expect(run([stopped, failed])).toEqual({ ...failed, stoppedTwice: false });
	expect(run([stopped, stopped])).toEqual({ ...stopped, stoppedTwice: true });
	expect(run([failed, stopped])).toEqual({ ...failed, stoppedTwice: false });
	expect(run([{ rows: [] }])).toEqual({ rows: [], stoppedTwice: false });
});

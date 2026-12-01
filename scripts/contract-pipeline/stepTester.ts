// @harness-uid u_h2cj5iwl23
import { spawnSync } from 'node:child_process';
import type { StepOutcome } from './stepCase.types';
import { runFrozen, type FrozenTests } from './stepFrozen';
import { causeOf } from './stepScore';
import type { CheckCause } from './stepScore.types';
import type { StepTaskResult } from './stepTask';
import type {
	ContractRow,
	Judged,
	JudgeOptions,
	TesterRow,
	TesterRun,
	TesterRunner,
	TesterVerdicts
} from './stepTester.types';

export type { Judged, TesterRunner } from './stepTester.types';

/**
 * One tester run decides every check of one unit and takes seconds (the largest measured: 8 s).
 * A run that is still there after this limit is stopped; HARNESS_STEP_TESTER_SECONDS changes it.
 */
export function testerLimitMs(env: NodeJS.ProcessEnv = process.env): number {
	const seconds = Number(env.HARNESS_STEP_TESTER_SECONDS ?? 60);
	return Number.isFinite(seconds) && seconds >= 1 ? seconds * 1_000 : 60_000;
}

/** One run of the shared tester for one unit, from the checks' data. No model call. */
export function runTester(cwd: string, tasks: string, unit: string): TesterRun {
	const args = ['scripts/contract-tester.ts', '--experimental', '--shadow', tasks];
	const timeout = testerLimitMs();
	const run = spawnSync(process.execPath, [...args, '--units', unit, '--format', 'json'], {
		cwd,
		encoding: 'utf8',
		timeout,
		killSignal: 'SIGKILL',
		maxBuffer: 32_000_000
	});
	try {
		const units = JSON.parse(run.stdout) as { unitId: string; rows: TesterRow[] }[];
		return { rows: units.find((entry) => entry.unitId === unit)?.rows ?? [] };
	} catch {
		const stopped = Boolean(run.signal);
		const note = stopped ? `Stopped after ${timeout / 1_000} s without verdicts. ` : '';
		return { stopped, error: note + (run.stderr || run.stdout || String(run.error)).slice(-2_000) };
	}
}

/** The shared tester's verdict per contract check of one unit, or the text of why there is none. */
export function testerRows(cwd: string, tasks: string, unit: string): TesterRow[] | string {
	const run = runTester(cwd, tasks, unit);
	return run.rows ?? run.error ?? '';
}

/**
 * The tester's verdicts for one unit. A run stopped at its limit is run once more and the second
 * run stands, whatever it gives; any other run stands as it is.
 */
export function testerVerdicts(
	cwd: string,
	tasks: string,
	unit: string,
	run: TesterRunner = runTester
): TesterVerdicts {
	const first = run(cwd, tasks, unit);
	if (!first.stopped) return { ...first, stoppedTwice: false };
	const second = run(cwd, tasks, unit);
	return { ...second, stoppedTwice: Boolean(second.stopped) };
}

/** What a check is told when both runs of its tester were stopped at the limit. */
export function stoppedTwiceNote(limitMs: number = testerLimitMs()): string {
	return `timeout: the tester run was stopped at its ${limitMs / 1_000} s limit twice without verdicts; most likely the new code never finishes.`;
}

const outcome = (name: string, body: string, diagnostic: string, cause?: CheckCause) => ({
	name,
	ok: !cause,
	attempts: 0,
	imports: [],
	body,
	diagnostic: cause ? diagnostic : undefined,
	cause
});

/**
 * Decide every contract check of the unit against the code now on disk. The shared tester is the
 * judge; the frozen test, proven on the existing code, decides only a check the tester reports it
 * cannot decide; a check with neither is undecided and counts as not passed. Each failed check
 * carries its cause: the code, the row itself (a contract defect), or nothing decided it. When the
 * tester was stopped at its limit twice, a check the frozen test did not decide fails with cause
 * `code` and is marked `timedOut`.
 */
export function judge(
	options: JudgeOptions,
	tasks: string,
	rows: ContractRow[],
	frozen?: FrozenTests
): { result: StepTaskResult; judged: Judged } {
	const unit = options.task.module.id;
	const run = testerVerdicts(options.cwd, tasks, unit, options.tester);
	const byCase = new Map((run.rows ?? []).map((row) => [row.caseId, row]));
	const open = rows.filter(
		(row) => (byCase.get(row.caseId)?.verdict ?? 'not-expressible') === 'not-expressible'
	);
	const backup = frozen && open.length ? runFrozen(options, frozen).outcomes : [];
	const judged: Judged = { tester: rows.length - open.length, fallback: [], undecided: [] };
	const outcomes = rows.map((row): StepOutcome => {
		const name = `${row.title ?? ''} #${row.caseId}`.trim();
		const verdict = byCase.get(row.caseId);
		if (verdict && verdict.verdict !== 'not-expressible')
			return outcome(
				name,
				JSON.stringify(row),
				`${verdict.verdict}${verdict.stage ? ' at ' + verdict.stage : ''}: ${verdict.reason}`,
				verdict.verdict === 'proven' ? undefined : causeOf(verdict.verdict)
			);
		const kept = backup.find((entry) => entry.name.endsWith('#' + row.caseId));
		if (kept) {
			judged.fallback.push(row.caseId);
			return kept;
		}
		if (run.stoppedTwice)
			return { ...outcome(name, JSON.stringify(row), stoppedTwiceNote(), 'code'), timedOut: true };
		judged.undecided.push(row.caseId);
		const why = run.rows ? verdict?.reason : 'The shared tester did not run: ' + run.error;
		return outcome(name, JSON.stringify(row), 'undecided: ' + (why ?? 'no verdict'), 'undecided');
	});
	return { result: judgedResult(outcomes), judged };
}

/** The step result of a judging: its outcomes, no test source and no model call. */
function judgedResult(outcomes: StepOutcome[]): StepTaskResult {
	return {
		source: '',
		draft: { imports: [], setup: '', bodies: new Map() },
		outcomes,
		failed: outcomes.filter((entry) => !entry.ok),
		calls: 0,
		costUsd: 0,
		inputTokens: 0,
		outputTokens: 0
	};
}

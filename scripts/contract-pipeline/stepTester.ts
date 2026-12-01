// @harness-uid u_h2cj5iwl23
import { spawnSync } from 'node:child_process';
import { runFrozen, type FrozenTests } from './stepFrozen';
import { causeOf } from './stepScore';
import type { CheckCause } from './stepScore.types';
import type { StepTaskOptions, StepTaskResult } from './stepTask';

type Verdict = 'proven' | 'refused' | 'contract-defect' | 'not-expressible' | 'timeout';
interface TesterRow {
	caseId: string;
	verdict: Verdict;
	reason: string;
	stage?: string;
}
interface ContractRow {
	caseId: string;
	title?: string;
	[field: string]: unknown;
}

/** Who decided the contract checks of one unit. */
export interface Judged {
	/** Checks the shared tester gave a verdict on. */
	tester: number;
	/** Checks the shared tester could not decide, decided by the frozen fallback test. */
	fallback: string[];
	/** Checks nothing decided. */
	undecided: string[];
}

/**
 * One tester run decides every check of one unit and takes seconds (the largest measured: 8 s).
 * A run that is still there after this limit is stopped; HARNESS_STEP_TESTER_SECONDS changes it.
 */
export function testerLimitMs(env: NodeJS.ProcessEnv = process.env): number {
	const seconds = Number(env.HARNESS_STEP_TESTER_SECONDS ?? 60);
	return Number.isFinite(seconds) && seconds >= 1 ? seconds * 1_000 : 60_000;
}

/** The shared tester's verdict per contract check of one unit, from the checks' data. No model call. */
export function testerRows(cwd: string, tasks: string, unit: string): TesterRow[] | string {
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
		return units.find((entry) => entry.unitId === unit)?.rows ?? [];
	} catch {
		const stopped = run.signal ? `Stopped after ${timeout / 1_000} s without verdicts. ` : '';
		return stopped + (run.stderr || run.stdout || String(run.error)).slice(-2_000);
	}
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
 * carries its cause: the code, the row itself (a contract defect), or nothing decided it.
 */
export function judge(
	options: StepTaskOptions,
	tasks: string,
	rows: ContractRow[],
	frozen?: FrozenTests
): { result: StepTaskResult; judged: Judged } {
	const unit = options.task.module.id;
	const verdicts = testerRows(options.cwd, tasks, unit);
	const byCase = new Map(
		typeof verdicts === 'string' ? [] : verdicts.map((row) => [row.caseId, row])
	);
	const open = rows.filter(
		(row) => (byCase.get(row.caseId)?.verdict ?? 'not-expressible') === 'not-expressible'
	);
	const backup = frozen && open.length ? runFrozen(options, frozen).outcomes : [];
	const judged: Judged = { tester: rows.length - open.length, fallback: [], undecided: [] };
	const outcomes = rows.map((row) => {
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
		judged.undecided.push(row.caseId);
		const why =
			typeof verdicts === 'string' ? 'The shared tester did not run: ' + verdicts : verdict?.reason;
		return outcome(name, JSON.stringify(row), 'undecided: ' + (why ?? 'no verdict'), 'undecided');
	});
	const result: StepTaskResult = {
		source: '',
		draft: { imports: [], setup: '', bodies: new Map() },
		outcomes,
		failed: outcomes.filter((entry) => !entry.ok),
		calls: 0,
		costUsd: 0,
		inputTokens: 0,
		outputTokens: 0
	};
	return { result, judged };
}

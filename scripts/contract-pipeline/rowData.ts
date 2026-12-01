// @harness-uid u_h2cj5iwl23
import { join } from 'node:path';
import type { RowDataOptions, Slot, UnitRowData, UnitRun, Verdict } from './rowData.types';
import { answer, unitAsk } from './rowDataAsk';
import {
	ownData,
	putData,
	readDetails,
	withRows,
	writeDoc,
	type DataRow,
	type LoadedDoc,
	type TaskDoc
} from './rowDataTasks';
import type { StepReceipts } from './stepTask';
import { testerRows } from './stepTester';

/**
 * Give every contract check of one unit the data the tester decides it from. Rows are first judged
 * as they are; a proven row costs nothing. The rest get data from the model, the tester runs it
 * against the existing code, and only proven data is kept: a refused row goes back with the
 * tester's own words, and a row still unproven after the rounds goes out without data.
 */
export async function rowDataUnit(
	options: RowDataOptions,
	loaded: LoadedDoc
): Promise<{ doc: TaskDoc; report: UnitRowData }> {
	const started = Date.now();
	const receipts: StepReceipts = { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 };
	const slots = readDetails(loaded.doc).exampleTests.map(toSlot);
	const run: UnitRun = { options, loaded, slots, ignored: [], round: 0 };
	const notJudged = await judge(run);
	const error =
		notJudged ??
		(await fill(run, receipts).catch((thrown: unknown) => {
			options.signal.throwIfAborted();
			return thrown instanceof Error ? thrown.message : 'unknown failure';
		}));
	// A tester that never ran decided nothing: the document goes out as it came in.
	const rows = notJudged ? slots.map((slot) => slot.row) : slots.map(finalRow);
	const open = slots.filter((slot) => !slot.proven);
	const report: UnitRowData = {
		unit: loaded.doc.module,
		file: loaded.name,
		rows: slots.length,
		hadData: slots.filter((slot) => slot.hadData).length,
		written: slots.filter((slot) => slot.proven && slot.written).length,
		proven: slots.length - open.length,
		unproven: open.map(({ caseId, reason }) => ({
			caseId,
			reason: (reason ?? '').slice(0, 1_500)
		})),
		dropped: notJudged ? [] : open.filter((slot) => slot.hadData).map((slot) => slot.caseId),
		ignored: run.ignored,
		calls: receipts.calls,
		costUsd: Number(receipts.costUsd.toFixed(4)),
		seconds: Math.round((Date.now() - started) / 100) / 10,
		error
	};
	return { doc: withRows(loaded.doc, rows), report };
}

function toSlot(row: DataRow): Slot {
	const candidate = ownData(row);
	return {
		caseId: row.caseId ?? 'unnamed',
		row,
		hadData: Boolean(candidate),
		candidate,
		written: false,
		proven: false
	};
}

/** The row as the tester is shown it: with the model's data when there is some, else untouched. */
const tried = (slot: Slot) =>
	slot.written && slot.candidate ? putData(slot.row, slot.candidate) : slot.row;
const finalRow = (slot: Slot) => (slot.proven ? tried(slot) : putData(slot.row));

/**
 * One tester run over the rows not yet proven, with their current data, in a scratch tasks
 * directory of its own. A proven row is not run again: the tester decides each row by itself.
 */
async function judge(run: UnitRun): Promise<string | undefined> {
	const { options, loaded, slots } = run;
	const unit = loaded.doc.module;
	const open = slots.filter((slot) => !slot.proven);
	const tasks = join(options.out, 'scratch', unit, 'round-' + run.round);
	writeDoc(tasks, loaded.name, withRows(loaded.doc, open.map(tried)));
	const verdicts = await (options.tester ?? testerRows)(options.cwd, tasks, unit);
	if (typeof verdicts === 'string') {
		for (const slot of open) slot.reason ??= 'The shared tester did not run.';
		return 'The shared tester did not run: ' + verdicts.slice(-1_500);
	}
	const byCase = new Map(verdicts.map((verdict) => [verdict.caseId, verdict]));
	for (const slot of open) settle(slot, byCase.get(slot.caseId));
	return undefined;
}

function settle(slot: Slot, verdict?: Verdict): void {
	slot.proven = verdict?.verdict === 'proven';
	// A row with no data yet keeps the reason its reply was dropped: it says more than "no data".
	if (slot.proven || (!slot.candidate && slot.reason)) return;
	slot.reason = verdict
		? `${verdict.verdict}${verdict.stage ? ' at ' + verdict.stage : ''}: ${verdict.reason}`
		: 'The tester returned no verdict for this row.';
}

/** First answers, then the rounds: each one asks for the open rows and runs the tester once. */
async function fill(run: UnitRun, receipts: StepReceipts): Promise<string | undefined> {
	if (run.slots.every((slot) => slot.proven)) return undefined;
	const ask = unitAsk(run, receipts);
	const last = 1 + (run.options.rounds ?? 2);
	const stopAt = Date.now() + (run.options.unitSeconds ?? 180) * 1_000;
	for (run.round = 1; run.round <= last; run.round++) {
		const open = run.slots.filter((slot) => !slot.proven);
		if (!open.length) break;
		if (Date.now() > stopAt) return 'The unit ran out of time; open checks go out without data.';
		const changed = await answer(run, ask, open);
		run.options.signal.throwIfAborted();
		if (!changed) continue;
		const notJudged = await judge(run);
		if (notJudged) return notJudged;
	}
	return undefined;
}

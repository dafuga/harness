// @harness-uid u_h2cj5iwl23
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Slot, UnitRun } from './rowData.types';
import {
	readAnswers,
	type ReadAnswers,
	repairPrompt,
	rowDataReply,
	rowDataSystemPrompt,
	unitPrompt
} from './rowDataPrompt';
import { readDetails, unitSources } from './rowDataTasks';
import { askStep, type StepAsk } from './stepAsk';
import { meteredAsk, type StepReceipts, type StepTaskOptions } from './stepTask';

/** The unit's shared prompt is written once and cached by the provider across the unit's calls. */
export function unitAsk(run: UnitRun, receipts: StepReceipts): StepAsk {
	const { options } = run;
	const { doc } = run.loaded;
	const promptFile = join(options.out, 'step-prompts', doc.module + '.row-data.txt');
	mkdirSync(dirname(promptFile), { recursive: true, mode: 0o700 });
	const prompt = rowDataSystemPrompt({
		unit: doc.module,
		formats: options.formats,
		contract: doc.wantedContract,
		details: readDetails(doc),
		code: unitSources(options.cwd, doc.module)
	});
	writeFileSync(promptFile, prompt, { mode: 0o600 });
	const task = { module: { id: doc.module, files: [] } } as unknown as StepTaskOptions['task'];
	const { cwd, out, signal, effort, adapters } = options;
	return meteredAsk(
		{
			...{ task, cwd, out, signal, effort, adapters },
			callBudget: options.callBudget ?? 0.3,
			// The longest call measured took 35 s.
			callTimeoutMs: 90_000
		},
		promptFile,
		receipts,
		options.stage ?? 'build-sonnet'
	);
}

/** Round one asks once for every row without data; a row that has data is corrected on its own. */
export async function answer(run: UnitRun, ask: StepAsk, open: Slot[]): Promise<number> {
	const unit = run.loaded.doc.module;
	const together = run.round === 1 ? open.filter((slot) => !slot.candidate) : [];
	const jobs = open
		.filter((slot) => !together.includes(slot))
		.map((slot) => {
			const prompt = repairPrompt(unit, slot.row, slot.candidate, slot.reason ?? 'No answer yet.');
			return askFor(run, ask, [slot], { step: 'row-data-repair', prompt });
		});
	if (together.length) {
		const rows = together.map((slot) => slot.row);
		jobs.push(askFor(run, ask, together, { step: 'row-data', prompt: unitPrompt(unit, rows) }));
	}
	return (await Promise.all(jobs)).reduce((sum, count) => sum + count, 0);
}

/** One call for these rows. Returns how many of them got new data to try. */
async function askFor(
	run: UnitRun,
	ask: StepAsk,
	slots: Slot[],
	request: { step: string; prompt: string }
): Promise<number> {
	const { signal } = run.options;
	const reply = await askStep(ask, signal, { ...request, attempt: run.round }, rowDataReply);
	const asked = new Set(slots.map((slot) => slot.caseId));
	const read: ReadAnswers =
		'data' in reply
			? readAnswers(reply.data, asked)
			: { candidates: new Map(), problems: new Map(), ignored: [], failed: reply.problem };
	run.ignored.push(...read.ignored);
	return slots.reduce((changed, slot) => changed + take(slot, read), 0);
}

/** Put the reply's data on the row to try next, or note why the row still has none. */
function take(slot: Slot, read: ReadAnswers): number {
	const candidate = read.candidates.get(slot.caseId);
	if (candidate) {
		Object.assign(slot, { candidate, written: true });
		return 1;
	}
	// A row that has data keeps the tester's reason about it: that is still what is wrong.
	if (!slot.candidate)
		slot.reason =
			read.failed ?? read.problems.get(slot.caseId) ?? 'The reply held no data for this row.';
	return 0;
}

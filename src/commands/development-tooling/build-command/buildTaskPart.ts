// @harness-uid u_kw7hf3onif
import { storedRowsBlock } from './buildGateScope';
import { lostChild, relaunched } from './buildLaunchRetry';
import { frameOwnRows } from './buildOwnRows';
import { unshownNote } from './buildPartUses';
import type { JudgedBuildRows } from './buildPartUses.types';
import { buildTaskInput } from './buildTaskInput';
import type { BuildPart, TaskBuildStageName } from './buildTask.types';
import type { TaskBuildRow, TaskRun } from './buildTaskRun.types';
import { examplesByPath } from './change-check/exampleSources';

export { codePart, refuse } from './buildPartCode';

/** A failed row. A child the runtime lost is the build's own trouble, never the part's contract. */
export function failure(
	stage: TaskBuildStageName,
	actor: string,
	error: unknown,
	tries = 1
): TaskBuildRow {
	const said = error instanceof Error ? error.message : String(error);
	const row = { stage, actor, result: 'fail' as const, costUsd: 0 };
	if (!lostChild(error))
		return { ...row, detail: said, cause: stage === 'contracts' ? 'contract' : 'code' };
	const times = tries > 1 ? `, ${tries} times` : '';
	return { ...row, detail: `the runtime lost a child command${times}: ${said}`, cause: 'spawn' };
}

/** A lost add may have run all the same: the queue then refuses its id, and the task is there. */
const queuedBefore = (error: unknown) =>
	error instanceof Error && error.message.startsWith('Task id already exists');

const maxRerunIds = 20;

/** Advance an immutable queue id (`build-item-part` -> `build-item-part-r2` -> `-r3`) on rerun. */
export function nextRerunId(current: string): string {
	const match = /^(.*)-r(\d+)$/.exec(current);
	const base = match ? match[1] : current;
	const next = match ? Number(match[2]) + 1 : 2;
	return `${base}-r${next}`;
}

/** Run a queue-add action, advancing an immutable id with `-rN` when an earlier build already used it. */
export async function withRerunId(
	act: () => Promise<void>,
	takenPrefix: string,
	advance: () => void
): Promise<void> {
	for (let rerun = 0; ; rerun++) {
		try {
			await act();
			return;
		} catch (error) {
			const taken = error instanceof Error && error.message.startsWith(takenPrefix);
			if (!taken || rerun >= maxRerunIds) throw error;
			advance();
		}
	}
}

/** Queue the part's module task; its source is the build branch with every earlier wave landed. */
export async function contracts(run: TaskRun, part: BuildPart) {
	const { build, plan, ports } = run;
	const started = ports.now();
	let unshown = '';
	let tries = 0;
	try {
		if (part.refusal) throw new Error(part.refusal);
		const used = build.parts.filter((child) => part.uses.includes(child.name));
		const targets = used.map((child) => child.target);
		const landed = await examplesByPath(targets, ports.source);
		const rows = build.judge && (await fixedRows(run, build.judge.rows, part));
		const judged = { rows, judge: build.judge };
		const addPart = () => {
			const input = buildTaskInput(plan, build, part, { module: part.module!, landed, ...judged });
			return relaunched(() => (tries++, ports.add(input)), queuedBefore);
		};
		await withRerunId(addPart, 'Task id already exists', () => {
			part.task = nextRerunId(part.task);
		});
		unshown = unshownNote(rows?.unshown);
	} catch (error) {
		return run.record(part, failure('contracts', 'harness task add', error, tries), started);
	}
	const task = `task ${part.task} for ${part.module} at ${part.registered ?? 'its registered unit'}`;
	const detail = unshown ? `${task}; ${unshown}` : task;
	const row = { stage: 'contracts' as const, actor: 'harness task add', detail, costUsd: 0 };
	return run.record(part, { ...row, result: 'pass' }, started);
}

/**
 * The part's rows as the build fixed them; a judged build never queues a part without them, nor
 * any part of rows fixed with a look that was not read: no worker is paid for a plan defect.
 * A build of selected parts weighs them and the parts they use, as the contract stage did.
 */
async function fixedRows(run: TaskRun, file: string, part: BuildPart) {
	const text = await run.ports.source(file);
	const fixed = text === undefined ? undefined : (JSON.parse(text) as JudgedBuildRows);
	const block = fixed && storedRowsBlock(fixed, run.plan, run.build.selected);
	if (block) throw new Error(block);
	const rows = fixed?.parts.find((row) => row.part === part.name);
	if (!rows) throw new Error(`The fixed rows in ${file} name no part "${part.name}".`);
	return frameOwnRows(run, part, fixed!, rows);
}

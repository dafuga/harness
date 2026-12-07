// @harness-uid u_kw7hf3onif
import { settleExisting } from './buildExistingExtend';
import { codePart, contracts, refuse } from './buildTaskPart';
import { pooled } from './buildTaskPool';
import { built, passed, waveNote } from './buildTaskWaves';
import type { BuildPart } from './buildTask.types';
import type { TaskRun, WaveTurn } from './buildTaskRun.types';

/**
 * Whether one more attempt fits the budget even if every part in flight costs as much as the
 * dearest row so far: a part started ahead never spends what the next wave would be refused.
 */
function fitsAhead({ receipt, build }: TaskRun, flying: number) {
	const costs = build.parts.flatMap((part) => part.stages.map((row) => row.costUsd));
	const each = Math.max(build.reserveUsd!, ...costs);
	return receipt.costUsd + flying * each + build.reserveUsd! <= receipt.budgetUsd + 1e-9;
}

/**
 * One wave's turn: queue its parts, run them at once up to the limit, land what passed and note
 * the wave. A later part whose own parts are all built starts beside a part of this wave that is
 * still being repaired, and is noted in its own wave's turn. False stops the build.
 */
export async function buildWave(run: TaskRun, { label, ready, early, ahead, began }: WaveTurn) {
	const { receipt, build, ports } = run;
	if (ready.length && !run.budget.affordable()) return refuse(run, ready[0]);
	const started = ports.now();
	// An existing layout part is judged as it is first; only one that differs gets a task.
	const queued = async (parts: BuildPart[]) => {
		for (const part of parts) began.set(part, part.stages.length);
		const tasks: BuildPart[] = [];
		for (const part of parts) {
			const judged = await settleExisting(run, part);
			if (judged && (passed(part, 'contracts') || (await contracts(run, part)))) tasks.push(part);
		}
		return tasks;
	};
	let flying = 0;
	const code = async (part: BuildPart) => {
		flying++;
		await codePart(run, part).finally(() => flying--);
	};
	// What starts ahead builds on real code: everything built so far lands first.
	const more = async () => {
		const next = run.stopped || !fitsAhead(run, flying) ? [] : ahead();
		if (next.length) await land(run, [...began.keys()].filter(built));
		return queued(next);
	};
	await pooled(await queued(ready), build.concurrency!, code, more);
	await land(run, [...began.keys()].filter(built));
	const mine = new Set([...early, ...ready]);
	const parts = build.parts
		.filter((part) => mine.has(part))
		.map((part) => ({ part, rows: part.stages.slice(began.get(part)) }));
	const minutes = (ports.now() - started) / 60_000;
	await note(
		run,
		waveNote({ item: receipt.item, label, limit: build.concurrency!, minutes, parts })
	);
	return !run.stopped;
}

/** Put passed parts on the build branch, so the next wave's tasks start from their real code. */
export async function land(run: TaskRun, parts: BuildPart[]) {
	const fresh = parts.filter((part) => part.checkpoint && !part.landed);
	if (!fresh.length) return;
	const commit = await run.ports.land(
		fresh.map((part) => ({
			component: part.component,
			checkpoint: part.checkpoint!,
			files: [part.target, part.test]
		}))
	);
	for (const part of fresh) part.landed = commit;
	await run.save();
}

/** A tracker note is a report: failing to post one never stops a paid build. */
export const note = (run: TaskRun, text: string) => run.ports.note(text).catch(() => undefined);

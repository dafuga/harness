import { sweep } from './checkUnitEvents';
import { takePreviewMs } from './warmPool';
import { scheduleNative } from '../checkUnitCapacity';
import { runVitestFiles, nativeWorkerLimit } from '../checkUnitThread';
import { withPool } from '../checkUnitPoolRun';
import { readScores, scoreHost } from '../checkUnitScores';
import type { Receipt, UnitSelection, UnitJob } from '../checkUnitProtocol.types';

// Give Playwright a third of the slots and reserve one for contract replay.
export async function runLanes<T>(
	slots: number,
	native: (cap: () => number) => Promise<T[]>,
	pool: (contexts: number) => Promise<T[]>
) {
	if (slots < 3) return [...(await native(() => Infinity)), ...(await pool(slots))];
	const contexts = Math.floor(slots / 3);
	let busy = true;
	const [tests, shots] = await Promise.allSettled([
		native(() => (busy ? slots - contexts - 1 : Infinity)),
		pool(contexts).finally(() => {
			busy = false;
		})
	]);
	if (tests.status === 'rejected') throw tests.reason;
	if (shots.status === 'rejected') throw shots.reason;
	return [...tests.value, ...shots.value];
}

/** Results already measured on this exact tree. A failed code unit always runs again. */
export function knownRows(home: string, tree: string, jobs: UnitJob[], options: UnitSelection) {
	if (options.trial || options.full) return [];
	const scores = readScores(home, tree);
	return jobs.flatMap((job): Receipt[] => {
		const score = scores.get(job.id, scoreHost({}));
		if (!score || (score.error && score.match === undefined)) return [];
		const usable = options.against || options.design || !score.error;
		if (!usable || (options.design && score.designPassed === false)) return [];
		const { match, designPassed, error } = score;
		return [{ id: job.id, match, designPassed, error, elapsedMs: 0 }];
	});
}

export async function runPending(
	root: string,
	head: string,
	pending: UnitJob[],
	options: UnitSelection & { tree?: string },
	spent: { codeMs: number; picturesMs: number; previewMs?: number }
) {
	const timed = async (stage: 'codeMs' | 'picturesMs', work: () => Promise<Receipt[]>) => {
		const started = performance.now();
		try {
			return await work();
		} finally {
			const preview = stage === 'picturesMs' ? takePreviewMs() : 0;
			if (preview) spent.previewMs = preview;
			spent[stage] = Math.max(spent[stage], performance.now() - started - preview);
		}
	};
	const trial = !!options.trial;
	const filesToRun = pending.filter((job) => job.testFile);
	const pooled = pending.filter((job) => !job.testFile);
	const peer = options.share === 'all' && !trial ? head : undefined;
	// A fixed count is not reduced to make room for pictures, which have their own contexts.
	const native = (cap: () => number) =>
		scheduleNative(
			filesToRun,
			sweep.getStore()?.workers ? () => Infinity : cap,
			() => nativeWorkerLimit(filesToRun.length),
			(batch, limit) => runVitestFiles(root, batch, limit, peer)
		);
	const runNative = (cap = () => Infinity) => timed('codeMs', () => native(cap));
	const runPool = (contexts = Infinity) =>
		timed('picturesMs', () => withPool(root, head, pooled, options, contexts));
	return filesToRun.length && pooled.length
		? runLanes(await nativeWorkerLimit(pending.length + 1), runNative, runPool)
		: [...(await runNative()), ...(await runPool())];
}

export function finishRows(jobs: UnitJob[], rows: Receipt[], design: boolean) {
	if (design)
		for (const row of rows)
			if (row.designPassed === false) row.error = row.designError ?? 'Prototype target not reached';
	const order = new Map(jobs.map((job, i) => [job.id, i]));
	return rows.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
}

/** Results from earlier runs on the same content, so a caller can tell reused from missing. */
export function reusedRows(jobs: UnitJob[], pending: UnitJob[], known: Receipt[]): Receipt[] {
	const ran = new Set(pending.map((job) => job.id));
	const scored = new Map(known.map((row) => [row.id, row]));
	return jobs.flatMap((job) =>
		ran.has(job.id) ? [] : [scored.get(job.id) ?? { id: job.id, elapsedMs: 0 }]
	);
}

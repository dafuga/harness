// @harness-uid u_kw7hf3onif
import type { RepoModule } from './moduleCatalog.types';
import { hasRecordedStage } from './planReplay';
import { planSplitBudgets } from './planStageSplit';
import type { DataNeed, MainSection, SharedComponent, VisionRowShape } from './planStageSplit.types';

const normKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');
const decisionRank: Record<SharedComponent['decision'], number> = {
	reuse: 4,
	'reuse-planned': 3,
	adapt: 2,
	new: 1
};

/** Ranks repo modules for a small batch of planned data modules and caps to limit. */
export function rankRepoModulesForBatch(
	entries: RepoModule[],
	batch: DataNeed[],
	limit: number = planSplitBudgets.maxRepoModulesPerCall
): RepoModule[] {
	const words = new Set(
		batch
			.flatMap((b) =>
				`${b.name} ${b.description} ${b.usedBy.join(' ')}`.toLowerCase().split(/[^a-z0-9]+/)
			)
			.filter((w) => w.length >= 3)
	);
	const score = (m: RepoModule) => {
		const hay = `${m.path} ${m.summary}`.toLowerCase();
		let pts = /\.examples\//.test(m.path) ? -10 : 0;
		for (const w of words) if (hay.includes(w)) pts += 3;
		if (/(?:service|store|client|source|reading|api|helper|controller)/.test(hay)) pts += 1;
		return pts;
	};
	return [...entries]
		.sort((a, b) => score(b) - score(a) || a.path.localeCompare(b.path))
		.slice(0, limit);
}

/** Deterministically merges and deduplicates per-region data needs, unioning usedBy. */
export function mergeDataNeeds(batches: DataNeed[][]): DataNeed[] {
	const byKey = new Map<string, DataNeed>();
	for (const item of batches.flat()) {
		const key = normKey(item.name);
		const prev = byKey.get(key);
		if (!prev) {
			byKey.set(key, { ...item, usedBy: [...new Set(item.usedBy)] });
			continue;
		}
		prev.usedBy = [...new Set([...prev.usedBy, ...item.usedBy])];
	}
	return [...byKey.values()].slice(0, 12);
}

/** Deterministically merges and deduplicates per-region main sections preserving first order. */
export function mergeMainSections(batches: MainSection[][]): MainSection[] {
	const byKey = new Map<string, MainSection>();
	for (const item of batches.flat()) {
		const key = normKey(item.name);
		if (!byKey.has(key)) byKey.set(key, item);
	}
	return [...byKey.values()];
}

/** Deterministically merges per-region shared components, unioning usedBy and keeping strongest match. */
export function mergeSharedComponents(batches: SharedComponent[][]): SharedComponent[] {
	const byKey = new Map<string, SharedComponent>();
	for (const item of batches.flat()) {
		const key = normKey(item.name);
		const prev = byKey.get(key);
		if (!prev) {
			byKey.set(key, { ...item, usedBy: [...new Set(item.usedBy)] });
			continue;
		}
		prev.usedBy = [...new Set([...prev.usedBy, ...item.usedBy])];
		if (decisionRank[item.decision] > decisionRank[prev.decision]) {
			prev.decision = item.decision;
			if (item.library) prev.library = item.library;
		} else if (!prev.library && item.library) prev.library = item.library;
	}
	return [...byKey.values()];
}

export function chunkArray<T>(items: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
	return out;
}

function batchOverflow(
	curLen: number,
	nextLarge: boolean,
	nextArea: number,
	nextChars: number
) {
	if (!curLen) return false;
	const cap = nextLarge ? planSplitBudgets.maxVisionCropsSplit : planSplitBudgets.maxVisionCropsSmall;
	return (
		curLen >= cap ||
		nextArea > planSplitBudgets.maxVisionBatchAreaPx ||
		nextChars > planSplitBudgets.maxVisionBatchPromptChars
	);
}

/** Partitions vision-check crops into bounded batches (<=2 for large screens, up to 5 for small fixtures). */
export function partitionVisionBatches<T extends VisionRowShape>(
	rows: T[]
): { offset: number; rows: T[] }[] {
	const batches: { offset: number; rows: T[] }[] = [];
	let cur: T[] = [],
		offset = 0,
		area = 0,
		chars = 0,
		large = false;
	for (let i = 0; i < rows.length; i++) {
		const r = rows[i];
		const rArea = r.picture.width * r.picture.height;
		const rChars = r.name.length + r.description.length + 180;
		const isLarge = rArea > planSplitBudgets.maxVisionSmallCropAreaPx;
		if (batchOverflow(cur.length, large || isLarge, area + rArea, chars + rChars)) {
			batches.push({ offset, rows: cur });
			cur = [];
			offset = i;
			area = 0;
			chars = 0;
			large = false;
		}
		cur.push(r);
		area += rArea;
		chars += rChars;
		large = large || isLarge;
	}
	if (cur.length) batches.push({ offset, rows: cur });
	return batches;
}

/** Resolves vision-check batches, preserving 5-row grouping only for legacy single-batch replay fixtures. */
export async function resolveVisionBatches<T extends VisionRowShape>(
	rows: T[],
	replies: string | undefined,
	passIndex: number
): Promise<{ offset: number; rows: T[] }[]> {
	const legacyFive =
		Boolean(replies) &&
		(await hasRecordedStage(replies, `vision-check-${passIndex}-0`)) &&
		!(await hasRecordedStage(replies, `vision-check-${passIndex}-1`)) &&
		!(await hasRecordedStage(replies, `vision-check-${passIndex}-2`));
	if (!legacyFive) return partitionVisionBatches(rows);
	return rows
		.map((_, i) => i)
		.filter((i) => i % 5 === 0)
		.map((offset) => ({ offset, rows: rows.slice(offset, offset + 5) }));
}

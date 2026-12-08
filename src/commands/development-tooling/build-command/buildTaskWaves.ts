// @harness-uid u_kw7hf3onif
import { turnsLeft } from './buildRetry';
import { roundCoders } from './buildRoundCoder';
import type { BuildPart, TaskBuildStage } from './buildTask.types';
import type { WaveNote } from './buildTaskRun.types';
import { unreadSeen } from './part-tester/partUnread';

/** What a tester row says, to its end, of a look that was not read. */
const unreadTail = new RegExp(`${unreadSeen}.*$`);

/** Every part the named parts compose, directly or through the parts between them. */
function below(roots: BuildPart[], named: Map<string, BuildPart>) {
	const seen = new Set<BuildPart>(roots);
	const visit = (part: BuildPart) => {
		for (const child of part.uses.map((name) => named.get(name)))
			if (child && !seen.has(child)) visit((seen.add(child), child));
	};
	roots.forEach(visit);
	return seen;
}

/**
 * Pure: group the parts into dependency waves. A part sits one wave after the deepest part it
 * composes, so everything in a wave can be built at the same time. Reused parts need no wave,
 * and a dependency cycle is cut where it closes. Shared layout parts come first: they and what
 * they compose fill the first waves, and every other part waits for the last of them, so the
 * one sidebar or top bar is there before any component, section or page that uses it starts.
 */
export function taskWaves(parts: BuildPart[]): BuildPart[][] {
	const named = new Map(parts.map((part) => [part.name, part]));
	const depth = new Map<BuildPart, number>();
	const open = new Set<BuildPart>();
	const measure = (part: BuildPart): number => {
		const known = depth.get(part);
		if (known !== undefined) return known;
		open.add(part);
		const under = part.uses
			.map((name) => named.get(name))
			.filter((child) => child !== undefined && !open.has(child))
			.map((child) => measure(child!));
		open.delete(part);
		const level = part.reused ? 0 : Math.max(0, ...under) + 1;
		depth.set(part, level);
		return level;
	};
	const first = below(
		parts.filter((part) => part.kind === 'layout'),
		named
	);
	const shell = Math.max(0, ...[...first].map(measure));
	const waves: BuildPart[][] = [];
	for (const part of parts) {
		const level = measure(part) && measure(part) + (first.has(part) ? 0 : shell);
		if (level > 0) (waves[level - 1] ??= []).push(part);
	}
	return waves.filter(Boolean);
}

export const passed = (part: BuildPart, stage: TaskBuildStage['stage']) =>
	part.stages.filter((row) => row.stage === stage).at(-1)?.result === 'pass';

/** A part is built when its file was there before the build or its own tester passed. */
export const built = (part: BuildPart) => part.reused || passed(part, 'tester');

/**
 * Pure: the parts of one wave that can start: not built yet, not waiting for another page's
 * build of a shared component, and everything below them is built.
 */
export function readyParts(wave: BuildPart[], earlier: BuildPart[]) {
	const below = new Map(earlier.map((part) => [part.name, part]));
	return wave.filter(
		(part) =>
			!built(part) &&
			part.registry?.state !== 'wait' &&
			part.uses.every((name) => !below.has(name) || built(below.get(name)!))
	);
}

/**
 * Pure: the parts of later waves that can start while wave `index` still runs: all they compose
 * is built, so a part of this wave that is still being repaired does not hold them. A wave of
 * shared layout parts lets nothing start ahead: the one sidebar or top bar comes first.
 */
export function aheadParts(parts: BuildPart[], waves: BuildPart[][], index: number) {
	const named = new Map(parts.map((part) => [part.name, part]));
	const shell = below(
		parts.filter((part) => part.kind === 'layout'),
		named
	);
	if (waves[index].some((part) => shell.has(part))) return [];
	return waves
		.slice(index + 1)
		.flatMap((wave, at) => readyParts(wave, waves.slice(0, index + 1 + at).flat()));
}
const sum = (rows: TaskBuildStage[], key: 'minutes' | 'costUsd') =>
	rows.reduce((total, row) => total + row[key], 0);

/** Pure: what rows cost. With a round whose stopped worker printed no cost it is an estimate. */
function spent(rows: TaskBuildStage[]) {
	const cost = `USD ${sum(rows, 'costUsd').toFixed(3)}`;
	if (!rows.some((row) => row.costRangeUsd)) return cost;
	const least = rows.reduce((sum, row) => sum + (row.costRangeUsd?.minimumUsd ?? row.costUsd), 0);
	return `${cost} (estimate, at least ${least.toFixed(3)})`;
}

/** What a wave left of one part: its last row, or why it ran none. */
function partResult(part: BuildPart, last?: TaskBuildStage) {
	if (last) return `${last.stage} ${last.result}${last.cause ? ` (${last.cause})` : ''}`;
	return turnsLeft(part) ? 'not started' : 'retry spent';
}

/** Pure: one tracker note for a finished wave: a summary line, then one line per part. */
export function waveNote({ item, label, limit, minutes, parts }: WaveNote) {
	const count = parts.length;
	const done = parts.filter((row) => built(row.part)).length;
	const cost = spent(parts.flatMap((row) => row.rows));
	const lines = parts.map(({ part, rows }) => {
		const last = rows.at(-1);
		const coder = rows.filter((row) => row.stage === 'code').at(-1) ?? last;
		// Each round's model, when more than one wrote: "a x2, b".
		const wrote = roundCoders(rows) ?? coder?.actor ?? 'none';
		const result = partResult(part, last);
		// A look the tester could not read stands beside the part: its failure is the plan's defect.
		const unread = unreadTail.exec(last?.detail ?? '')?.[0];
		return `${part.component} | ${wrote} | ${result} | ${sum(rows, 'minutes').toFixed(2)} min | ${spent(rows)}${unread ? ` | ${unread}` : ''}`;
	});
	const head = `[build:${item}] ${label} | ${count} part${count === 1 ? '' : 's'}, up to ${limit} at once | ${minutes.toFixed(2)} min | ${cost} | ${done} passed, ${count - done} failed`;
	return [head, ...lines].join('\n');
}

// @harness-uid u_kw7hf3onif
import type { BuildPart, TaskBuildStage } from './buildTask.types';
import type { WaveNote } from './buildTaskRun.types';

/**
 * Pure: group the parts into dependency waves. A part sits one wave after the deepest part it
 * composes, so everything in a wave can be built at the same time. Reused parts need no wave,
 * and a dependency cycle is cut where it closes.
 */
export function taskWaves(parts: BuildPart[]): BuildPart[][] {
	const named = new Map(parts.map((part) => [part.name, part]));
	const depth = new Map<BuildPart, number>();
	const open = new Set<BuildPart>();
	const measure = (part: BuildPart): number => {
		const known = depth.get(part);
		if (known !== undefined) return known;
		open.add(part);
		const below = part.uses
			.map((name) => named.get(name))
			.filter((child) => child !== undefined && !open.has(child))
			.map((child) => measure(child!));
		open.delete(part);
		const level = part.reused ? 0 : Math.max(0, ...below) + 1;
		depth.set(part, level);
		return level;
	};
	const waves: BuildPart[][] = [];
	for (const part of parts) if (measure(part) > 0) (waves[measure(part) - 1] ??= []).push(part);
	return waves;
}

export const passed = (part: BuildPart, stage: TaskBuildStage['stage']) =>
	part.stages.some((row) => row.stage === stage && row.result === 'pass');

/** A part is built when its file was there before the build or its own tester passed. */
export const built = (part: BuildPart) => part.reused || passed(part, 'tester');

/** Pure: the parts of one wave that can start: not built yet, and everything below them is. */
export function readyParts(wave: BuildPart[], earlier: BuildPart[]) {
	const below = new Map(earlier.map((part) => [part.name, part]));
	return wave.filter(
		(part) => !built(part) && part.uses.every((name) => !below.has(name) || built(below.get(name)!))
	);
}

const sum = (rows: TaskBuildStage[], key: 'minutes' | 'costUsd') =>
	rows.reduce((total, row) => total + row[key], 0);

/** Words of a row's detail that stand beside the part in its wave line, or nothing. */
const said = (words: RegExp, row?: TaskBuildStage) => {
	const found = words.exec(row?.detail ?? '')?.[0];
	return found ? ` | ${found}` : '';
};

/** Pure: one tracker note for a finished wave: a summary line, then one line per part. */
export function waveNote({ item, label, limit, minutes, parts }: WaveNote) {
	const count = parts.length;
	const done = parts.filter((row) => built(row.part)).length;
	const cost = sum(
		parts.flatMap((row) => row.rows),
		'costUsd'
	);
	const lines = parts.map(({ part, rows }) => {
		const last = rows.at(-1);
		const coder = rows.filter((row) => row.stage === 'code').at(-1) ?? last;
		const result = last
			? `${last.stage} ${last.result}${last.cause ? ` (${last.cause})` : ''}`
			: 'not started';
		// What the tester did not judge and a wait for a start stand beside the part, never silent.
		const beside = said(/look not judged.*$/, last) + said(/waited [\d.]+ min for a start/, coder);
		return `${part.component} | ${coder?.actor ?? 'none'} | ${result} | ${sum(rows, 'minutes').toFixed(2)} min | USD ${sum(rows, 'costUsd').toFixed(3)}${beside}`;
	});
	const head = `[build:${item}] ${label} | ${count} part${count === 1 ? '' : 's'}, up to ${limit} at once | ${minutes.toFixed(2)} min | USD ${cost.toFixed(3)} | ${done} passed, ${count - done} failed`;
	return [head, ...lines].join('\n');
}

// @harness-uid u_k4wz6rdj3b
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type { TimeLine, TimeLineRun, TimeLineSettings, TimeSpan } from './timeLine.types';

const schema = z.strictObject({
	stages: z.record(z.string(), z.string().min(1)),
	targets: z.record(z.string(), z.number().positive())
});
const seconds = (ms: number) => Math.round(ms / 10) / 100;

/** Of two pieces, the one that started last; of two that started together, the inner one. */
const inner = (left: { from: number; to: number }, right: { from: number; to: number }) =>
	right.from > left.from || (right.from === left.from && right.to <= left.to);

/** Who a moment belongs to: of the pieces running then, the innermost. */
function ownTimes(spans: readonly TimeSpan[], totalMs: number) {
	const pieces = spans
		.map((span) => ({
			...span,
			from: Math.max(0, span.startMs),
			to: Math.min(totalMs, span.startMs + span.elapsedMs)
		}))
		.filter((piece) => piece.to > piece.from);
	const marks = [...new Set([0, totalMs, ...pieces.flatMap(({ from, to }) => [from, to])])].sort(
		(left, right) => left - right
	);
	return marks.slice(1).map((end, index) => {
		const from = marks[index];
		const running = pieces.filter((piece) => piece.from <= from && piece.to >= end);
		const owner = running.reduce<(typeof pieces)[number] | undefined>(
			(last, piece) => (!last || inner(last, piece) ? piece : last),
			undefined
		);
		return { owner, ms: end - from };
	});
}

function add(sums: Map<string, number>, name: string, ms: number) {
	sums.set(name, (sums.get(name) ?? 0) + ms);
}

const largest = (sums: ReadonlyMap<string, number>) =>
	[...sums].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));

/** One line that says where the time of a run went. */
export function timeLine(settings: TimeLineSettings) {
	const { stages, targets } = moduleSettings('time-line', schema, settings);
	return (run: TimeLineRun): TimeLine => {
		const { at, item, kind, what, host, workers, totalMs, units, result } = run;
		const byStage = new Map<string, number>();
		const byUnit = new Map<string, number>();
		for (const { owner, ms } of ownTimes(run.spans, totalMs)) {
			add(byStage, (owner && stages[owner.name]) ?? 'other', ms);
			if (owner) add(byUnit, owner.unit ?? owner.name, ms);
		}
		for (const { unit, ms, reused } of units) if (!reused) add(byUnit, unit, ms);
		const ranked = largest(byStage);
		const target = targets[kind];
		const line: TimeLine = {
			...{ at, item, kind, what, host, workers },
			units: units.length,
			reused: units.filter((unit) => unit.reused).length,
			total_s: seconds(totalMs),
			stages: Object.fromEntries(ranked.map(([stage, ms]) => [stage, seconds(ms)])),
			slowest: largest(byUnit)
				.slice(0, 5)
				.map(([unit, ms]) => ({ unit, s: seconds(ms) })),
			result
		};
		if (target !== undefined && totalMs > target * 1000)
			line.over_target = { target_s: target, slowest_stage: ranked[0][0] };
		return line;
	};
}

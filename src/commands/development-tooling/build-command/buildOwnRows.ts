// @harness-uid u_kw7hf3onif
import type { ContractRow, PartRows } from './buildPartRows.types';
import type { JudgedBuildRows } from './buildPartUses.types';
import type { BuildPart, TaskBuild } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';

/**
 * Pure: whether the build takes a part from the shared component list as it is: the plan marked
 * it against the list, the list holds it, and it is judged before any task and never written.
 */
export const reusedAsIs = (part: BuildPart) =>
	Boolean(part.existing) && part.registry?.state === 'reuse';

/** Pure: an existing shared part currently extended for this page from the shared list. */
export const extendedReused = (part: BuildPart) =>
	Boolean(
		part.extended && (part.registry?.state === 'reuse' || part.registry?.state === 'differs')
	);

/** Pure: whether a component source renders a `children` snippet slot. */
export const isFrameSlotSource = (source?: string) =>
	Boolean(source && /\{@render\s+children\b|\bchildren\??\s*:[^;\n}]*\bSnippet\b/.test(source));

/** A part this build makes: its check holds it to every row the build fixed for it. */
const judgedInFull = (part: BuildPart) => !part.reused && !part.existing;

const holds = (part: PartRows, row: ContractRow) =>
	part.rows.some(
		(held) => held.id === row.id && held.kind === row.kind && held.value === row.value
	);

/**
 * Pure: the plan names of the parts that compose a part, directly or through other parts, and
 * that this build makes and judges in full, nearest first. They are the parts a reused
 * component's content can be left to: each is held to every row under its own crop.
 */
export function composersOf(build: Pick<TaskBuild, 'parts'>, part: BuildPart): string[] {
	const seen = new Set([part.name]);
	const above: BuildPart[] = [];
	for (let below = [part.name]; below.length; ) {
		const users = build.parts.filter(
			(row) => !seen.has(row.name) && row.uses.some((name) => below.includes(name))
		);
		for (const row of users) seen.add(row.name);
		above.push(...users);
		below = users.map((row) => row.name);
	}
	return above.filter(judgedInFull).map((row) => row.name);
}

const keepsFullRows = (part: BuildPart, rows: PartRows) =>
	!extendedReused(part) ||
	part.kind === 'layout' ||
	Boolean(rows.shell) ||
	Boolean(rows.slots?.length) ||
	!rows.rows.length;

/**
 * Pure: for an extended shared `children`-slot frame whose content rows are all held by its
 * composers, strip parent-owned content rows from its brief/contract while keeping its style.
 * Shared layouts keep their full rows and icons so icon and nav changes remain in the worker brief.
 */
export async function frameOwnRows<Row extends PartRows>(
	run: Pick<TaskRun, 'build' | 'ports'>,
	part: BuildPart,
	fixed: JudgedBuildRows,
	rows: Row
): Promise<Row> {
	if (keepsFullRows(part, rows)) return rows;
	const source = await run.ports.source(part.target);
	if (!isFrameSlotSource(source)) return rows;
	const above = composersOf(run.build, part).flatMap(
		(name) => fixed.parts.find((entry) => entry.part === name) ?? []
	);
	if (!above.length || rows.rows.some((row) => !above.some((holder) => holds(holder, row))))
		return rows;
	const drawn = { struck: undefined, paints: undefined, surfaces: undefined, icons: undefined };
	return {
		...rows,
		...drawn,
		bands: undefined,
		marks: undefined,
		phone: undefined,
		rows: [],
		own: true
	};
}

/**
 * Pure: what the check of a component reused (or extended) from the shared list adds: `--reused`
 * with the parts above it that are judged in full, as a JSON list.
 */
export const reusedArgv = (build: Pick<TaskBuild, 'parts'>, part: BuildPart) =>
	reusedAsIs(part) || extendedReused(part)
		? ['--reused', JSON.stringify(composersOf(build, part))]
		: [];

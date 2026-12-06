// @harness-uid u_kw7hf3onif
import { basename } from 'node:path';
import type { BuildRows, PartRows } from './buildPartRows.types';
import { turnsLeft } from './buildRetry';
import type { BuildPart } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';
import { built } from './buildTaskWaves';

const rowIdPattern = /\b(?:e|p|pi)\d+\b/g;

/** Collect built, non-reused descendants of `root` in plan order. */
function builtDescendants(root: BuildPart, parts: BuildPart[]): BuildPart[] {
	const byName = new Map(parts.map((part) => [part.name, part]));
	const seen = new Set<string>();
	const visit = (part: BuildPart) => {
		for (const name of part.uses) {
			if (seen.has(name)) continue;
			seen.add(name);
			const child = byName.get(name);
			if (child) visit(child);
		}
	};
	visit(root);
	const made = (part: BuildPart) => !part.reused && !part.existing;
	return parts.filter((part) => seen.has(part.name) && made(part) && built(part));
}

function namedInVerdict(child: BuildPart, verdict: string): boolean {
	if (verdict.includes(child.component) || verdict.includes(child.target)) return true;
	if (verdict.includes(basename(child.target))) return true;
	const escaped = child.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`\\b${escaped}\\b`).test(verdict);
}

function ownsFailingRow(
	child: BuildPart,
	rowIds: Set<string>,
	fixed: BuildRows | undefined
): boolean {
	if (!rowIds.size || !fixed) return false;
	const entry = fixed.parts.find((part: PartRows) => part.part === child.name);
	if (!entry) return false;
	const owned = [
		...entry.rows.map((row) => row.id),
		...(entry.phone?.rows.map((row) => row.id) ?? [])
	];
	return owned.some((id) => rowIds.has(id));
}

/** Pure: built non-reused child parts blamed by a parent/page tester failure verdict. */
export function blamedChildren(
	page: BuildPart,
	verdict: string,
	parts: BuildPart[],
	fixed?: BuildRows
): BuildPart[] {
	const rowIds = new Set(verdict.match(rowIdPattern) ?? []);
	return builtDescendants(page, parts).filter(
		(child) => namedInVerdict(child, verdict) || ownsFailingRow(child, rowIds, fixed)
	);
}

const requeuedForPage = (child: BuildPart) =>
	child.stages.some((row) => row.actor === 'page requeue');

/**
 * Whether a failed page tester names a built child that was not yet rebuilt for the page. The page
 * then keeps its ladder steps: the child is rebuilt first and the page climbs again beside it.
 */
export async function blamesChild(run: TaskRun, page: BuildPart, verdict: string) {
	if (page.kind !== 'page') return false;
	const blamed = blamedChildren(page, verdict, run.build.parts, await loadFixedRows(run));
	return blamed.some((child) => !requeuedForPage(child) && turnsLeft(child));
}

/** Requeue any built child part blamed by a failed page tester (at most once per child). */
export async function requeueBlamedChildren(
	run: TaskRun,
	scope: BuildPart[],
	requeued: Set<string>
): Promise<BuildPart[]> {
	const page = scope.find((part) => part.kind === 'page' && !built(part));
	const lastTester = page?.stages.filter((row) => row.stage === 'tester').at(-1);
	// A rebuild is a retry: both the child and the page it would be rebuilt for need one left.
	if (!page || !turnsLeft(page) || lastTester?.result !== 'fail') return [];
	const fixed = await loadFixedRows(run);
	const targets = blamedChildren(page, lastTester.detail, scope, fixed).filter(
		(child) => !requeued.has(child.name) && turnsLeft(child)
	);
	for (const child of targets) {
		requeued.add(child.name);
		child.landed = undefined;
		child.checkpoint = undefined;
		await run.record(
			child,
			{
				stage: 'tester',
				actor: 'page requeue',
				result: 'fail',
				cause: 'code',
				detail: `requeued after ${page.component} tester failed: ${lastTester.detail}`,
				costUsd: 0
			},
			run.ports.now()
		);
	}
	return targets;
}

async function loadFixedRows(run: TaskRun): Promise<BuildRows | undefined> {
	if (!run.build.judge) return undefined;
	const raw = await run.ports.source(run.build.judge.rows).catch(() => undefined);
	return raw ? (JSON.parse(raw) as BuildRows) : undefined;
}

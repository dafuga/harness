// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { extendedReused } from './buildOwnRows';
import { findRow } from './componentRegistry';
import type { RegistryPort, RegistryRow } from './componentRegistry.types';
import type { BuildPart } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';
import { built } from './buildTaskWaves';

/** What following a plan needs of a build: its receipt, parts, plan, effects and a way to save. */
export type ListedRun = Pick<TaskRun, 'receipt' | 'build' | 'plan' | 'ports'> & {
	save(): Promise<void>;
};

/** What a change plan decided of a unit this checkout holds: keep it, edit it, or replace it. */
const decided = new Set(['keep', 'edit', 'replace']);

/**
 * A part the plan marked against the shared-component list. A change plan's own decision on a
 * unit of this checkout stands, and so does the refusal of a shared layout the plan adapts; a
 * part it only calls new is the list's to answer, as it may exist on another branch.
 */
const listed = (part: BuildPart) =>
	part.registry &&
	!decided.has(part.action ?? '') &&
	!(part.kind === 'layout' && part.decision === 'adapt');

const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const ownTest = (part: BuildPart, file: string) => {
	const prefix = `${posix.dirname(part.test)}/${kebab(part.component)}.`;
	const base = part.extended ? part.test.replace(`.${kebab(part.extended)}.`, '.') : part.test;
	return file === base || file.startsWith(prefix);
};

const claimOf = (run: ListedRun, part: BuildPart) => {
	const own = (part.tests?.existing ?? []).filter((file) => ownTest(part, file));
	return {
		component: part.component,
		target: part.target,
		files: [...new Set([part.target, ...own, part.test])],
		...(run.build.judge ? { receipt: run.build.judge.hash } : {})
	};
};

const said = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 300);

/** Nothing of a waiting part is registered, queued or paid for here: it is another page's to make. */
function wait(part: BuildPart, owner: string | undefined, reason?: string) {
	part.registry = { ...part.registry!, state: 'wait', owner, reason };
	part.existing ??= {};
}

/** Use an existing component as it is: bring its pinned files when this checkout lacks them. */
async function reuse(run: ListedRun, port: RegistryPort, part: BuildPart, row: RegistryRow) {
	const mark = part.registry!;
	try {
		if ((await run.ports.source(row.target)) === undefined) await port.fetch(row);
	} catch (error) {
		return wait(part, row.owner, said(error));
	}
	const pin = { owner: row.owner, branch: row.branch, commit: row.commit };
	const named = { component: row.component, target: row.target };
	part.registry = { ...mark, state: 'reuse', ...named, ...pin, reason: undefined };
	// Listed under another name since the plan was marked, the part is that component from here on.
	part.component = row.component;
	part.target = row.target;
	part.refusal = undefined;
	// Drawn behind this page only, it is taken as it is; otherwise it is judged at this page's crop.
	if (mark.backdrop) part.reused = true;
	else part.existing ??= {};
	return undefined;
}

/** The plan's own pin of an existing component, for a list that no longer names it. */
const pinned = (run: ListedRun, part: BuildPart): RegistryRow => ({
	...claimOf(run, part),
	...{ owner: part.registry!.owner ?? 'the plan', status: 'EXISTING', at: '', from: 'file' },
	...{ branch: part.registry!.branch, commit: part.registry!.commit }
});

/** A component this page's plan proposed (or took from an idle owner) is built here, once. */
async function buildHere(run: ListedRun, port: RegistryPort, part: BuildPart, row?: RegistryRow) {
	const claim = row?.owner !== run.plan.name;
	if (claim && !(await port.plan(claimOf(run, part), row)))
		return wait(part, row?.owner ?? part.registry!.owner);
	part.registry = { ...part.registry!, state: 'build', owner: run.plan.name, reason: undefined };
	part.existing = undefined;
	part.refusal = undefined;
	return undefined;
}

const canTakeOver = (part: BuildPart) =>
	!part.registry!.backdrop &&
	(part.registry!.mark === 'reuse-planned' || part.registry!.mark === 'new-shared');

const ownerOf = (part: BuildPart, row?: RegistryRow) => row?.owner ?? part.registry!.owner;

const isOwnPart = (run: ListedRun, part: BuildPart, owner: string | undefined, row?: RegistryRow) =>
	owner === run.plan.name || (!row && part.registry!.mark === 'new-shared');

const ownerLive = (port: RegistryPort, owner: string | undefined) =>
	port.ownerLive && owner ? port.ownerLive(owner) : Promise.resolve(true);

/** One marked part against the list as it is now: reuse it, wait for its owner, or build it here. */
async function follow(run: ListedRun, port: RegistryPort, part: BuildPart, row?: RegistryRow) {
	const { mark } = part.registry!;
	if (row?.status === 'EXISTING') return reuse(run, port, part, row);
	if (mark === 'reuse-existing' && !row) return reuse(run, port, part, pinned(run, part));
	const rowOwner = ownerOf(part, row);
	if (isOwnPart(run, part, rowOwner, row)) return buildHere(run, port, part, row);
	if (canTakeOver(part) && !(await ownerLive(port, rowOwner)))
		return buildHere(run, port, part, row);
	return wait(part, rowOwner);
}

function withCachedOwnerLive(port: RegistryPort): RegistryPort {
	if (!port.ownerLive) return port;
	const live = new Map<string, boolean>();
	const ownerLive = async (owner: string) => {
		if (!live.has(owner)) live.set(owner, await port.ownerLive!(owner).catch(() => true));
		return live.get(owner)!;
	};
	return { ...port, ownerLive };
}

async function noteFollowed(run: ListedRun, marked: BuildPart[]) {
	const group = (state: string) => {
		const parts = marked.filter((part) => part.registry!.state === state);
		const named = parts.map((part) => `${part.component} (${part.registry!.owner ?? 'unknown'})`);
		return named.length ? [`${state}: ${named.join(', ')}`] : [];
	};
	const lines = [...group('reuse'), ...group('wait'), ...group('build')].join(' | ');
	const text = `[build:${run.receipt.item}] shared components | ${lines}`;
	await run.ports.note(text).catch(() => undefined);
}

/**
 * Before anything is registered or queued: do with every marked part what its plan said, against
 * the list as it is now. The build decides nothing of its own: an existing component is used, a
 * component another page's plan proposed is waited for, and one this page's plan proposed is built
 * here, once. A list that cannot be read makes every marked part wait; none is built blind.
 */
export async function followPlan(run: ListedRun, scope: BuildPart[]) {
	const port = run.ports.registry;
	const marked = scope.filter((part) => listed(part) && !built(part));
	if (!port || !marked.length) return;
	try {
		const rows = await port.view(marked.map((part) => part.target));
		const checked = withCachedOwnerLive(port);
		for (const part of marked) await follow(run, checked, part, findRow(rows, part.target));
	} catch (error) {
		const reason = `the shared-component list could not be read: ${said(error)}`;
		for (const part of marked) wait(part, part.registry!.owner, reason);
	}
	await run.save();
	await noteFollowed(run, marked);
}

/** As a wave lands: flip every component this build made or extended to EXISTING, pinned to `commit`. */
export async function flipPassed(run: ListedRun, targets: string[], commit: string) {
	const port = run.ports.registry;
	const mine = (part: BuildPart) =>
		(part.registry?.state === 'build' || extendedReused(part)) &&
		!part.registry?.published &&
		targets.includes(part.target);
	for (const part of port ? run.build.parts.filter(mine) : []) {
		try {
			const shared = await port!.passed({ ...claimOf(run, part), commit });
			const pin = { branch: shared.branch, commit: shared.commit, published: shared.published };
			const state = part.extended ? ('reuse' as const) : part.registry!.state;
			part.registry = { ...part.registry!, state, ...pin, reason: undefined };
		} catch (error) {
			part.registry!.reason = `not listed as existing yet: ${said(error)}`;
			const text = `[build:${run.receipt.item}] ${part.component} is ${part.registry!.reason}`;
			await run.ports.note(text).catch(() => undefined);
		}
	}
}

/** Trouble that is the host's or the budget's: the component did not fail, it was not tried. */
const notTried = new Set(['budget', 'infra', 'auth', 'spawn']);

/** A marked part that ended the run failed by its own build: not one that was never tried. */
function failedHere(part: BuildPart) {
	const last = part.stages.at(-1);
	if (!part.registry || built(part) || last?.result !== 'fail') return undefined;
	return notTried.has(last.cause ?? '') ? undefined : last;
}

const variantFail = (part: BuildPart, cause: string | undefined) =>
	cause === 'differs' ||
	cause === 'compat' ||
	(part.kind === 'component' && part.stages.some((row) => row.cause === 'differs'));

/**
 * At the end of a run: a reused component that is not this page's drawing is marked so, and the
 * list is told of every component this build was to make and could not.
 */
export async function settleFollowed(run: ListedRun, scope: BuildPart[]) {
	const port = run.ports.registry;
	if (!port) return;
	for (const part of scope) {
		const mark = part.registry;
		const last = failedHere(part);
		if (!mark || !last) continue;
		if (mark.state === 'reuse' && variantFail(part, last.cause)) mark.state = 'differs';
		if (mark.state !== 'build') continue;
		const evidence = part.handoff?.evidence ? { evidence: part.handoff.evidence } : {};
		await port.failed({ ...claimOf(run, part), ...evidence }).catch(() => undefined);
	}
	await run.save();
}

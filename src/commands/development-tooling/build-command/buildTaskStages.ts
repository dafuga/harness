// @harness-uid u_kw7hf3onif
import { requeueBlamedChildren } from './buildChildRequeue';
import { settleFailures } from './buildFailureAct';
import { judgePageSizes } from './buildJudge';
import { failure, nextRerunId, withRerunId } from './buildTaskPart';
import { buildBudget } from './buildTaskPool';
import { activeParts } from './buildTaskSelect';
import { aheadParts, built, readyParts, taskWaves } from './buildTaskWaves';
import { buildWave, land, note } from './buildWaveRun';
import type { BuildSheetRecord } from './buildSheet.types';
import type { BuildPart, PublishedPlan, TaskBuildPorts } from './buildTask.types';
import type { SaveReceipt, TaskRun } from './buildTaskRun.types';
import type { LiveReceipt } from './liveReceipt.types';

export { newTaskBuild } from './buildTaskOrder';

/** Bottom-up build in dependency waves: contracts → code → tester, landing each wave on the build branch. */
export async function runTaskBuild(
	receipt: LiveReceipt,
	plan: PublishedPlan,
	ports: TaskBuildPorts,
	save: SaveReceipt
) {
	const run = newRun(receipt, plan, ports, save);
	const scope = activeParts(run.build);
	const waves = taskWaves(scope);
	let prepared = Boolean(await prepare(run, scope));
	if (prepared) await runWavesWithRequeue(run, scope, waves);
	await settleFailures(run, scope, async (held) => {
		prepared ||= Boolean(await prepare(run, scope));
		if (prepared) await runWavesWithRequeue(run, scope, waves, held);
	});
	receipt.status = buildOutcome(run.build.parts, scope);
	const judgment = await pageJudgment(run);
	if (judgment) receipt.pageJudgment = judgment;
	const sheet = await buildSheet(run);
	if (sheet) run.build.sheet = sheet;
	await run.save();
	return receipt;
}

/** Whole-page viewport/theme judgment summary from the page part's tester report, when present. */
function pageJudgment({ build, ports }: TaskRun) {
	const page = build.parts.find((part) => part.kind === 'page');
	if (!build.judge || !page) return undefined;
	return (ports.pageJudgment ?? judgePageSizes)(build.judge, page).catch(() => undefined);
}

/** One picture of every part's design crop beside what was built, on a pass and on a blocked build. */
async function buildSheet({ build, plan, ports }: TaskRun): Promise<BuildSheetRecord | undefined> {
	if (!ports.sheet) return undefined;
	try {
		return { path: await ports.sheet(build, plan) };
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		return { reason: reason.split('\n')[0].slice(0, 300) };
	}
}

/** The waves in order, and the children a failed page blames again; `held` parts are left as they are. */
async function runWavesWithRequeue(
	run: TaskRun,
	scope: BuildPart[],
	waves: BuildPart[][],
	held = new Set<BuildPart>()
) {
	const requeued = new Set<string>();
	for (;;) {
		// A part runs once in a pass: in its own wave, or ahead of it beside a slower earlier wave.
		const began = new Map<BuildPart, number>();
		const fresh = (parts: BuildPart[]) =>
			parts.filter((part) => !began.has(part) && !held.has(part));
		for (const [index, wave] of waves.entries()) {
			const ready = fresh(readyParts(wave, waves.slice(0, index).flat()));
			const early = wave.filter((part) => began.has(part));
			const label = `wave ${index + 1} of ${waves.length}`;
			const ahead = () => fresh(aheadParts(scope, waves, index));
			if (!ready.length && !early.length) continue;
			if (!(await buildWave(run, { label, ready, early, ahead, began }))) return;
		}
		if (run.stopped || scope.every(built)) return;
		const children = await requeueBlamedChildren(run, scope, requeued);
		if (!children.length) return;
		const names = children.map((child) => child.name).join(', ');
		await note(run, `[build:${run.receipt.item}] requeued ${names} after page tester failed`);
	}
}

function buildOutcome(all: BuildPart[], scope: BuildPart[]): LiveReceipt['status'] {
	if (all.every(built)) return 'built';
	return scope.every(built) ? 'parts-built' : 'build-blocked';
}

function newRun(
	receipt: LiveReceipt,
	plan: PublishedPlan,
	ports: TaskBuildPorts,
	save: SaveReceipt
) {
	const build = receipt.taskBuild!;
	build.concurrency ??= 12;
	build.reserveUsd ??= 0.25;
	// Parts finish in any order; receipts are written one at a time, each on the one before.
	let written = Promise.resolve();
	const run: TaskRun = {
		receipt,
		build,
		plan,
		ports,
		budget: buildBudget(() => receipt.costUsd, receipt.budgetUsd, build.reserveUsd),
		stopped: false,
		save: () => (written = written.then(() => save(receipt))),
		record: async (part, row, started) => {
			part.stages.push({ ...row, minutes: (ports.now() - started) / 60_000 });
			receipt.costUsd += row.costUsd;
			await run.save();
			return row.result === 'pass';
		}
	};
	return run;
}

/** Before the first wave: the feature, every unregistered target in one commit, unlanded parts. */
async function prepare(run: TaskRun, scope: BuildPart[]) {
	const { receipt, build, plan, ports } = run;
	const held = (part: BuildPart) => part.existing ?? (part.kind === 'layout' && part.refusal);
	const pending = scope.filter((part) => !part.reused && !part.module && !held(part));
	const started = ports.now();
	receipt.status = 'registering-target';
	try {
		if (!build.featureAdded) {
			const tldr = `Build ${plan.name} bottom-up from its published plan.`;
			await withRerunId(
				() => ports.feature({ id: build.feature, goal: receipt.goal, tldr }),
				'Feature context is immutable',
				() => void (build.feature = nextRerunId(build.feature))
			);
			build.featureAdded = true;
		}
		if (pending.length) await register(run, pending, started);
		await ports.prepareSvelteKit?.([build.target, ...scope.map((part) => part.target)]);
		build.judge ??= await ports.judge(plan, { target: build.target, parts: build.selected });
		build.reuse ??= await reusable(run);
		await land(run, scope.filter(built));
	} catch (error) {
		const first = pending[0] ?? scope.find((part) => !built(part)) ?? scope[0] ?? build.parts[0];
		return run.record(first, failure('contracts', 'harness build prepare', error), started);
	}
	receipt.status = 'queued-task';
	return true;
}

async function register(run: TaskRun, pending: BuildPart[], started: number) {
	const { receipt, ports } = run;
	// A new part's files are written from its kind's scaffold template; an edited file is kept.
	const targets = pending.map(({ target, component: title, kind, test }) => ({
		...{ target, title, kind, test }
	}));
	const registered = await ports.registerTargets(targets);
	pending.forEach((part, index) => {
		part.module = registered[index].module;
		part.registered = registered[index].commit;
		if (registered[index].scaffold) part.scaffold = registered[index].scaffold;
	});
	await run.save();
	const minutes = ((ports.now() - started) / 60_000).toFixed(2);
	const count = `${pending.length} target${pending.length === 1 ? '' : 's'}`;
	await note(
		run,
		`[build:${receipt.item}] registered ${count} in one commit ${registered[0].commit} | ${minutes} min | USD 0`
	);
}

/** The registered components the page's package can import, listed and committed once. */
function reusable({ receipt, build, plan, ports }: TaskRun) {
	const components = receipt.inventory?.components ?? [];
	// A dropped layout part is no part of the build, and none is told to import one that exists.
	const gone = (build.dropped ?? []).map((part) => part.target);
	const skip = [...build.parts.map((part) => part.target), ...gone];
	return ports.reuse?.({ plan, target: build.target, components, skip });
}

// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { ModuleTaskService } from '../../../services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../../../services/agents-providers/ModuleTaskWorkerService';
import { loadUnits } from '../../../workflows/development-tooling/load-units/loadUnits';
import { changeVerdict, testsNaming } from './buildChangeLookup';
import { adoptEffects } from './buildAdoptEffects';
import { handOffPart } from './buildFailureHandoff';
import type { HandoffInput } from './buildFailureHandoff.types';
import { judgeExistingFile } from './buildExistingJudge';
import { fixBuildJudge, forgetVerdict, judgePageSizes, judgeVerdict } from './buildJudge';
import { judgedTurns } from './buildRetry';
import { askedTurns } from './buildRoundCoder';
import type { Worked } from './buildRetry.types';
import { buildSheetRequest, writeBuildSheet } from './buildSheet';
import { ensureSvelteKitSync } from './buildSvelteKitSync';
import { atomsLookup, listReuse, seedTarget } from './buildTargetSeed';
import { commitPaths, indexBuiltUnits, landBuiltParts } from './landBuiltParts';
import { mockTaskRunner } from './mockTaskRunner';
import { planAdmissionWaitMs } from './planCallDeadline';
import { trackerBuildCall } from './buildTracker';
import type { BuildTargetInput, BuiltPartInput, TaskBuildPorts } from './buildTask.types';

/**
 * Wall limit of one part's worker turn, in minutes. In build run 106 (build/sbk6zejn71, the code
 * stages of 36 parts in build.json) the longest turn took 5.56 min, for Card frame; SettingsRow's
 * 12.46 min was 3 min of work held open by a background command. Three times the longest turn.
 */
const partLimitMinutes = 17;

const queuedResourceNotice = 'waiting for resources';
const resourceWaitRx =
	/resource queue|resource reservation|resource request|waiting for resource|memory pressure|cpu reserve|memory reserve|resource telemetry/i;

function formatResourceNotice(reason?: string): string {
	const detail = reason?.trim();
	return detail ? `${queuedResourceNotice} (${detail})` : queuedResourceNotice;
}

/** Aborts as a timeout counting admitted time only: no queue wait, first or later, burns the limit. */
export function partLimit(
	limitMs: number = partLimitMinutes * 60_000,
	onQueuedNotice?: (message: string) => void,
	queuedNoticeMs: number = 30_000
) {
	const limit = new AbortController();
	const reason = `stopped at the ${partLimitMinutes} min part limit`;
	const stop = () => limit.abort(new DOMException(reason, 'TimeoutError'));
	let [admitted, noticed] = [false, false];
	let [waitReason, lastNotice]: (string | undefined)[] = [];
	let [leftMs, since] = [limitMs, undefined as number | undefined];
	let timer: ReturnType<typeof setTimeout> | undefined;
	const emitNotice = () => {
		if (admitted || !onQueuedNotice) return;
		const message = formatResourceNotice(waitReason);
		if (message === lastNotice) return;
		lastNotice = message;
		onQueuedNotice(message);
	};
	const noticeTimer = onQueuedNotice
		? setTimeout(() => {
				noticed = true;
				emitNotice();
			}, queuedNoticeMs)
		: undefined;
	const hold = () => {
		if (!timer || since === undefined) return;
		clearTimeout(timer);
		[leftMs, since, timer] = [Math.max(0, leftMs - (Date.now() - since)), undefined, undefined];
	};
	const waiting = (nextReason: string) => {
		hold();
		const trimmed = nextReason.trim();
		if (!trimmed) return;
		waitReason = trimmed;
		if (noticed) emitNotice();
	};
	const start = () => {
		admitted = true;
		clearTimeout(noticeTimer);
		if (timer || limit.signal.aborted) return;
		[since, timer] = [Date.now(), setTimeout(stop, leftMs)];
	};
	const clear = () => {
		clearTimeout(noticeTimer);
		clearTimeout(timer);
	};
	const notice = () => formatResourceNotice(waitReason);
	return { signal: limit.signal, reason, admitted: () => admitted, notice, waiting, start, clear };
}

/** Live effects: committed target units, the task queue and one foreground worker turn per call. */
export function taskBuildPorts(root: string, tracker: string): TaskBuildPorts {
	const service = new ModuleTaskService(root);
	return {
		registerTargets: (targets) => registerTargets(root, targets),
		prepareSvelteKit: (targets) => ensureSvelteKitSync(root, targets),
		reuse: (input) => listReuse(root, input),
		land: (parts) => landAndIndex(root, parts),
		// A MOCK rehearsal reads the design's look too and stops where a real build would.
		judge: (plan, scope) => fixBuildJudge(root, plan, process.env, scope),
		forget: forgetVerdict,
		verdict: judgeVerdict,
		pageJudgment: judgePageSizes,
		judgeExisting: (build, part) => judgeExistingFile(root, build, part),
		testsOf: (source) => testsNaming(root, source),
		change: changeVerdict,
		sheet: (build, plan) => writeBuildSheet(buildSheetRequest(root, build, plan)),
		source: async (path) =>
			existsSync(join(root, path)) ? readFile(join(root, path), 'utf8') : undefined,
		note: async (text) => void (await trackerBuildCall(['note', tracker, text])),
		feature: async (input) => void (await service.feature(input)),
		add: async (input) => void (await service.add(input)),
		retry: async (task) => void (await service.retry(task, { keepWork: true })),
		handoff: async (input) => handOff(root, service, input),
		kept: adoptEffects(root),
		work: async (worker, module, files, turns) => {
			const limit = partLimit(partLimitMinutes * 60_000, (message) =>
				console.error(`[build:${tracker}] ${module}: ${message}`)
			);
			const options = {
				...{ allowTaskChecks: true, ...askedTurns(turns) },
				onAdmitted: limit.start,
				onWaiting: limit.waiting,
				waitTimeoutMs: planAdmissionWaitMs
			};
			const workers = new ModuleTaskWorkerService(root, mockTaskRunner(files), tracker, options);
			const outcome = await workers.once(worker, [module], limit.signal).finally(limit.clear);
			return workerOutcome(outcome, limit);
		},
		now: () => performance.now()
	};
}

function workerOutcomeError(
	blockedOnResources: boolean,
	limit: ReturnType<typeof partLimit>,
	error?: string
) {
	if (blockedOnResources) {
		const prefix = limit.notice();
		return error ? `${prefix}: ${error}` : prefix;
	}
	return limit.signal.aborted && error ? limit.reason : error;
}

const isBlockedOnResources = (status: string, admitted: boolean, error?: string) =>
	status === 'failed' && !admitted && resourceWaitRx.test(error ?? '');

export function workerOutcome(outcome: Worked, limit: ReturnType<typeof partLimit>) {
	// A worker that claimed nothing ran no coder turn.
	if (!('task' in outcome)) {
		const none = { costUsd: 0, checkPassed: false, turns: 0 };
		return { ...none, status: outcome.status, error: problems(outcome) };
	}
	const result = outcome.result;
	const executions = result.executions ?? [];
	const blockedOnResources = isBlockedOnResources(outcome.status, limit.admitted(), result.error);
	return {
		status: blockedOnResources ? ('blocked' as const) : outcome.status,
		// A turn the limit stopped fails with the limit, in place of the CLI's interruption.
		error: workerOutcomeError(blockedOnResources, limit, result.error),
		checkpoint: result.checkpointCommit,
		model: result.reportedModel ?? result.model,
		costUsd: executions.reduce((sum, row) => sum + (row.apiCost?.usd ?? 0), 0),
		checkPassed: result.checkRounds?.at(-1)?.status === 'passed',
		turns: judgedTurns(result.checkRounds?.length ?? 0, executions.length)
	};
}

async function handOff(root: string, service: ModuleTaskService, input: HandoffInput) {
	const shown = await service.show(input.part.task).catch(() => undefined);
	const effects = { env: process.env, call: trackerBuildCall };
	return handOffPart({ ...input, root, task: shown?.task }, effects);
}

function problems(outcome: { problems?: unknown }) {
	return outcome.problems ? JSON.stringify(outcome.problems).slice(0, 400) : undefined;
}

/** Land a wave, then index its units. The index serves later plans: failing it never undoes a landing. */
async function landAndIndex(root: string, parts: BuiltPartInput[]) {
	const landed = await landBuiltParts(root, parts);
	const files = parts.flatMap((part) => part.files);
	return indexBuiltUnits(root, files).catch(() => landed);
}

/** Write missing targets from their scaffold templates and commit them with their registry manifests in one index pass and one commit. */
async function registerTargets(root: string, targets: BuildTargetInput[]) {
	const git = new GitAdapter(root);
	const atoms = atomsLookup(root);
	const seeded: Awaited<ReturnType<typeof seedTarget>>[] = [];
	for (const target of targets) seeded.push(await seedTarget(root, target, atoms));
	const loaded = await loadUnits(root);
	const units = targets.map(({ target }) => {
		const unit = loaded.fresh.manifests.find((row) => row.owns.source.includes(target));
		if (!unit) throw new ExpectedCliError(`No unit owns ${target} after indexing.`);
		return unit;
	});
	const written = await loaded.repository.write(units);
	const subject =
		targets.length === 1
			? `chore: register the ${targets[0].title} build target`
			: `chore: register ${targets.length} build targets`;
	const paths = [
		...targets.map((row) => row.target),
		...seeded.flatMap((row) => row.paths),
		...written
	];
	const commit = await commitPaths(git, subject, paths);
	return units.map((unit, index) => ({
		...{ module: unit.id, commit },
		...(seeded[index].scaffold ? { scaffold: seeded[index].scaffold } : {})
	}));
}

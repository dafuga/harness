// @harness-uid u_7677s7vpwe
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { rungForAttempt } from './escalationPolicy';
import { createLivePipelineAdapters } from './livePipelineAdapters';
import { assertMockModeAllowed, createMockPipelineAdapters } from './mockPipelineAdapters';
import {
	buildPipelineSummary,
	finishSucceeded,
	runSingleModule,
	type EngineContext
} from './pipelineModuleRunner';
import { PipelineStore } from './pipelineStore';
import { loadPipelinePlan, readyModules } from './planLoader';
import { DEFAULT_QUOTA_STOP_PERCENT, evaluateQuotaGate } from './quotaGuard';
import type {
	PipelineAdapters,
	PipelineModuleContract,
	PipelineOptions,
	PipelineRunSummary
} from './taskPipeline.types';

export function defaultPipelineDbPath(root: string): string {
	return resolve(root, '.cache', 'harness', 'task-pipeline.sqlite');
}

export async function runTaskPipeline(
	root: string,
	options: PipelineOptions,
	signal: AbortSignal,
	adaptersOverride?: PipelineAdapters
): Promise<PipelineRunSummary> {
	const mock = Boolean(options.mock ?? process.env.HARNESS_PIPELINE_MOCK === '1');
	if (mock) assertMockModeAllowed();
	const planPath = resolve(root, options.planPath);
	const plan = await loadPipelinePlan(planPath);
	const trackerItem = options.trackerItem ?? plan.trackerItem;
	const baseBranch = options.baseBranch ?? 'HEAD';
	const maxConcurrency = Math.max(1, options.maxConcurrency ?? 3);
	const quotaStopPercent = options.quotaStopPercent ?? DEFAULT_QUOTA_STOP_PERCENT;
	const store = new PipelineStore(options.dbPath ?? defaultPipelineDbPath(root));
	const adapters =
		adaptersOverride ??
		(mock ? createMockPipelineAdapters() : createLivePipelineAdapters(root, options.runner));
	try {
		const run = store.createRun({
			id: `pipe-${randomUUID().slice(0, 8)}`,
			plan,
			planPath,
			trackerItem,
			baseBranch,
			mock,
			maxConcurrency,
			quotaStopPercent
		});
		const ctx = createContext({
			store,
			plan,
			adapters,
			runId: run.id,
			trackerItem,
			baseBranch,
			maxConcurrency,
			quotaStopPercent,
			skipIntegrationReview: Boolean(options.skipIntegrationReview)
		});
		return await executeLoop(ctx, signal);
	} finally {
		store.close();
	}
}

export async function resumeTaskPipeline(
	root: string,
	runId: string,
	options: {
		dbPath?: string;
		mock?: boolean;
		skipIntegrationReview?: boolean;
		adaptersOverride?: PipelineAdapters;
	},
	signal: AbortSignal
): Promise<PipelineRunSummary> {
	const store = new PipelineStore(options.dbPath ?? defaultPipelineDbPath(root));
	try {
		const run = store.getRun(runId);
		if (!run) throw new ExpectedCliError(`Pipeline run ${runId} not found.`);
		const mock = Boolean(options.mock ?? run.mock);
		if (mock) assertMockModeAllowed();
		const plan = await loadPipelinePlan(run.planPath);
		store.resetInterruptedModules(runId);
		store.updateRun(runId, 'running', { holdReason: null });
		const adapters =
			options.adaptersOverride ??
			(mock ? createMockPipelineAdapters() : createLivePipelineAdapters(root));
		const ctx = createContext({
			store,
			plan,
			adapters,
			runId,
			trackerItem: run.trackerItem,
			baseBranch: run.baseBranch,
			maxConcurrency: run.maxConcurrency,
			quotaStopPercent: run.quotaStopPercent,
			skipIntegrationReview: Boolean(options.skipIntegrationReview)
		});
		return await executeLoop(ctx, signal);
	} finally {
		store.close();
	}
}

export function getPipelineStatus(
	root: string,
	runId: string,
	dbPath?: string
): PipelineRunSummary {
	const store = new PipelineStore(dbPath ?? defaultPipelineDbPath(root));
	try {
		const run = store.getRun(runId);
		if (!run) throw new ExpectedCliError(`Pipeline run ${runId} not found.`);
		return buildPipelineSummary(store, runId, { triage: 0, integration: 0, inTok: 0, outTok: 0 });
	} finally {
		store.close();
	}
}

function createContext(
	input: Omit<
		EngineContext,
		| 'triageHints'
		| 'failureHistory'
		| 'triageCalls'
		| 'integrationCalls'
		| 'oneShotInputTokens'
		| 'oneShotOutputTokens'
	>
): EngineContext {
	return {
		...input,
		triageHints: new Map(),
		failureHistory: new Map(),
		triageCalls: 0,
		integrationCalls: 0,
		oneShotInputTokens: 0,
		oneShotOutputTokens: 0
	};
}

async function executeLoop(ctx: EngineContext, signal: AbortSignal): Promise<PipelineRunSummary> {
	while (!signal.aborted) {
		const modules = ctx.store.listModules(ctx.runId);
		if (modules.every((m) => m.status === 'landed')) {
			await finishSucceeded(ctx, signal);
			break;
		}
		const statuses = new Map(modules.map((m) => [m.moduleId, m.status]));
		const ready = readyModules(ctx.plan, statuses);
		if (ready.length === 0) {
			ctx.store.updateRun(ctx.runId, 'failed', { holdReason: 'blocked by failed dependencies' });
			break;
		}
		const batch = await scheduleBatch(ctx, ready);
		if (batch.heldReason) {
			ctx.store.updateRun(ctx.runId, 'held', { holdReason: batch.heldReason });
			await ctx.adapters.recordTrackerProgress(
				ctx.trackerItem,
				`Pipeline ${ctx.runId} held: ${batch.heldReason}`
			);
			break;
		}
		await Promise.all(
			batch.assignments.map((item) => runSingleModule(ctx, item.mod, item.host, signal))
		);
	}
	return buildPipelineSummary(ctx.store, ctx.runId, {
		triage: ctx.triageCalls,
		integration: ctx.integrationCalls,
		inTok: ctx.oneShotInputTokens,
		outTok: ctx.oneShotOutputTokens
	});
}

async function scheduleBatch(
	ctx: EngineContext,
	ready: readonly PipelineModuleContract[]
): Promise<{
	assignments: { mod: PipelineModuleContract; host: string }[];
	heldReason?: string;
}> {
	const assignments: { mod: PipelineModuleContract; host: string }[] = [];
	const usedHosts: string[] = [];
	for (const mod of ready.slice(0, ctx.maxConcurrency)) {
		const record = ctx.store.listModules(ctx.runId).find((m) => m.moduleId === mod.id);
		const rung = rungForAttempt((record?.attempts ?? 0) + 1);
		const gate = evaluateQuotaGate(
			await ctx.adapters.checkQuota(rung.provider),
			ctx.quotaStopPercent
		);
		if (!gate.allowed) {
			return assignments.length > 0
				? { assignments }
				: { assignments: [], heldReason: gate.reason! };
		}
		const placement = await ctx.adapters.placeHost(
			rung.provider === 'codex' ? 'codex' : 'claude',
			usedHosts
		);
		if (!placement.fits || !placement.host) {
			return assignments.length > 0
				? { assignments }
				: { assignments: [], heldReason: `capacity wait: ${placement.reason}` };
		}
		usedHosts.push(placement.host);
		assignments.push({ mod, host: placement.host });
	}
	return { assignments };
}

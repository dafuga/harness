// @harness-uid u_raxr4v2pob
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { PipelineError } from './PipelineError';
import type {
	EnvRecord,
	IntegrationReviewResult,
	MockPipelineConfig,
	ModuleExecutionInput,
	ModuleExecutionResult,
	ModuleVerificationResult,
	PipelineAdapters,
	PipelineModuleContract,
	PipelinePlacementDecision,
	PipelinePlan,
	PipelineQuotaReading,
	PipelineRung,
	TriageDecision
} from './taskPipeline.types';

export function assertMockModeAllowed(env: EnvRecord = process.env): void {
	if (env.NODE_ENV === 'production') {
		throw new ExpectedCliError('Pipeline mock mode is forbidden when NODE_ENV=production.');
	}
}

export function createMockPipelineAdapters(
	config: MockPipelineConfig = {},
	env: EnvRecord = process.env
): PipelineAdapters & { readonly logs: string[]; readonly landedOrder: string[] } {
	assertMockModeAllowed(env);
	const hosts = config.hosts ?? ['dcnuc3', 'harbor-mbp-2', 'daniel-primary-mbp'];
	const logs: string[] = [];
	const landedOrder: string[] = [];
	const counters = { quota: 0, place: 0 };
	const emit = (line: string) => {
		const tagged = `[MOCK] ${line}`;
		logs.push(tagged);
		config.onLog?.(tagged);
	};
	return {
		isMock: true,
		logs,
		landedOrder,
		checkQuota: (provider) => mockCheckQuota(provider, config, counters, emit),
		placeHost: (_kind, excludeHosts) =>
			mockPlaceHost(hosts, excludeHosts, { config, counters, emit }),
		runModule: (input) => mockRunModule(input, config, emit),
		verifyModule: (module, execution) => mockVerifyModule(module, execution, config, emit),
		landModule: (module, execution) =>
			mockLandModule(module, execution, { config, landedOrder, emit }),
		triageModule: (module, failures) => mockTriage(module, failures, emit),
		reviewIntegration: (plan, landedCommits) => mockReview(plan, landedCommits, emit),
		recordTrackerProgress: async (trackerItem, message) =>
			emit(`tracker note ${trackerItem}: ${message}`)
	};
}

async function mockCheckQuota(
	provider: PipelineRung['provider'],
	config: MockPipelineConfig,
	counters: { quota: number },
	emit: (line: string) => void
): Promise<PipelineQuotaReading> {
	counters.quota += 1;
	const pct =
		typeof config.quotaPercent === 'function'
			? config.quotaPercent(provider, counters.quota)
			: (config.quotaPercent ?? 28);
	emit(`quota ${provider}=${pct}%`);
	return {
		provider,
		weeklyUsedPercent: pct,
		source: 'mock-quota',
		resetsAt: '2026-12-07T00:00:00.000Z'
	};
}

async function mockPlaceHost(
	hosts: readonly string[],
	excludeHosts: readonly string[],
	state: { config: MockPipelineConfig; counters: { place: number }; emit: (line: string) => void }
): Promise<PipelinePlacementDecision> {
	state.counters.place += 1;
	if (
		state.config.capacityUnavailableCalls &&
		state.counters.place <= state.config.capacityUnavailableCalls
	) {
		state.emit('capacity wait: all hosts busy');
		return { host: null, fits: false, reason: 'mock hosts busy', rankedHosts: [...hosts] };
	}
	const available = hosts.find((host) => !excludeHosts.includes(host)) ?? null;
	if (!available) {
		return { host: null, fits: false, reason: 'all mock hosts busy', rankedHosts: [...hosts] };
	}
	state.emit(`placed on ${available}`);
	return {
		host: available,
		fits: true,
		reason: `mock headroom on ${available}`,
		rankedHosts: [...hosts]
	};
}

async function mockRunModule(
	input: ModuleExecutionInput,
	config: MockPipelineConfig,
	emit: (line: string) => void
): Promise<ModuleExecutionResult> {
	emit(
		`run ${input.module.id} attempt=${input.attemptNumber} model=${input.rung.model} host=${input.host}`
	);
	const failCount = config.failAttempts?.[input.module.id] ?? 0;
	if (input.attemptNumber <= failCount) {
		return {
			ok: false,
			summary: `Mock worker failure on ${input.module.id} attempt ${input.attemptNumber}`,
			error: `mock-exec-error: attempt ${input.attemptNumber} failed`,
			inputTokens: 1200,
			outputTokens: 350,
			durationMs: 25
		};
	}
	return {
		ok: true,
		commit: `mock-${input.module.id.toLowerCase()}-a${input.attemptNumber}`,
		summary: `Mock built ${input.module.id}`,
		inputTokens: 1500,
		outputTokens: 450,
		durationMs: 30
	};
}

async function mockVerifyModule(
	module: PipelineModuleContract,
	execution: ModuleExecutionResult,
	config: MockPipelineConfig,
	emit: (line: string) => void
): Promise<ModuleVerificationResult> {
	const attemptNum = Number(execution.commit?.split('-a').at(-1) ?? 1);
	const failCount = config.failVerification?.[module.id] ?? 0;
	if (attemptNum <= failCount) {
		emit(`verify ${module.id} FAILED attempt=${attemptNum}`);
		return {
			passed: false,
			command: module.verificationCommand ?? 'mock vitest',
			outputTail: `FAIL ${module.testFiles[0] ?? module.id}: expected true to be false`
		};
	}
	emit(`verify ${module.id} PASSED`);
	return {
		passed: true,
		command: module.verificationCommand ?? 'mock vitest',
		outputTail: `PASS ${module.testFiles[0] ?? module.id}`
	};
}

async function mockLandModule(
	module: PipelineModuleContract,
	execution: ModuleExecutionResult,
	state: { config: MockPipelineConfig; landedOrder: string[]; emit: (line: string) => void }
): Promise<{ landedCommit: string }> {
	const landedCommit = execution.commit ?? `mock-landed-${module.id}`;
	state.landedOrder.push(module.id);
	state.emit(`landed ${module.id} @ ${landedCommit}`);
	if (
		state.config.crashAfterLandedModules &&
		state.landedOrder.length === state.config.crashAfterLandedModules
	) {
		throw new PipelineError('SIMULATED_CRASH_AFTER_LAND');
	}
	return { landedCommit };
}

async function mockTriage(
	module: PipelineModuleContract,
	failures: readonly string[],
	emit: (line: string) => void
): Promise<TriageDecision> {
	emit(`one-shot triage ${module.id} after ${failures.length} failures`);
	return {
		action: 'escalate',
		hint: `Check ${module.ownerFiles[0] ?? module.id} edge case from prior failures`,
		model: 'claude-sonnet-5-5',
		inputTokens: 900,
		outputTokens: 120
	};
}

async function mockReview(
	plan: PipelinePlan,
	landedCommits: readonly { moduleId: string; commit: string }[],
	emit: (line: string) => void
): Promise<IntegrationReviewResult> {
	emit(`one-shot integration review ${plan.feature} (${landedCommits.length} modules)`);
	return {
		approved: true,
		summary: `[MOCK] Verified ${landedCommits.length}/${plan.modules.length} modules integrated cleanly.`,
		model: 'claude-sonnet-5-5',
		inputTokens: 800,
		outputTokens: 100
	};
}

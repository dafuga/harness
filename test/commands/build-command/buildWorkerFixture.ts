import { vi } from 'vitest';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import { ModuleTaskWorkerService } from '../../../src/services/agents-providers/ModuleTaskWorkerService';
import type { fakePorts } from './buildTaskFixture';

/**
 * A worker turn its CLI was stopped in at the 15 min call limit, as the task record of build
 * 9khwzhp8h7 kept round 1 of the HubWorkDialog page. A stopped CLI never prints its cost: the
 * tokens it streamed are priced as a range, and `usd` stays empty.
 */
export const stoppedTurn = {
	provider: 'claude',
	model: 'claude-haiku-5-5',
	intelligence: 'max',
	reportedModel: 'claude-haiku-5-5',
	usage: {
		inputTokens: 734280,
		outputTokens: 143189,
		cacheReadTokens: 489917,
		cacheWriteTokens: 244349,
		cacheWriteLongTokens: 244349,
		reportedCostUsd: null,
		reasoningTokens: null
	},
	apiCost: {
		usd: null,
		minimumUsd: 0.12536487,
		maximumUsd: 0.62682435,
		basis: 'standard-api-estimate',
		rateCard: 'standard-global-2026-11-19',
		source: 'https://platform.claude.com/docs/en/about-claude/pricing',
		note: 'Standard global token rates. Ranges reflect unknown cache and request context tiers.'
	},
	status: 'failed',
	failureCause: 'provider-error',
	startedAt: '2026-12-08T01:20:04.366Z',
	finishedAt: '2026-12-08T01:35:04.814Z'
};

/** A worker run of two turns: the first ended and printed its cost, the second was stopped. */
export const printedThenStopped = [{ apiCost: { usd: 0.25 } }, stoppedTurn];

const { minimumUsd, maximumUsd } = stoppedTurn.apiCost;

/**
 * The code row a build keeps for a round of that one turn: the most it can have cost, marked an
 * estimate by its range, under the CLI's own words.
 */
export const stoppedRow = {
	detail: 'worker failed: Task CLI timed out.',
	costUsd: maximumUsd,
	costRangeUsd: { minimumUsd, maximumUsd }
};

/** What the worker service gives back for that turn: the CLI's own words and the one execution. */
const timedOut = {
	model: 'claude-haiku-5-5',
	error: 'Task CLI timed out.',
	executions: [stoppedTurn]
};

/**
 * Run `build` over the build's live worker port and a worker service whose every turn was admitted
 * and stopped at the call limit: no CLI starts, the port reads the result as it reads a real one.
 */
export async function stoppedAtCallLimit<T>(
	fake: ReturnType<typeof fakePorts>,
	build: () => Promise<T>
) {
	const once = vi.spyOn(ModuleTaskWorkerService.prototype, 'once');
	once.mockImplementation(function (this: unknown) {
		(this as { options?: { onAdmitted?: () => void } }).options?.onAdmitted?.();
		return Promise.resolve({ status: 'failed', task: 'stub', result: timedOut } as never);
	});
	fake.ports.work = taskBuildPorts('.', 'zv81my49pj').work;
	try {
		return await build();
	} finally {
		once.mockRestore();
	}
}

// @harness-uid u_ukg7o7reue
import { z } from 'zod';
import { sanitizeText } from '$reports/lib/projects-sessions/project-overview/projectOverviewPrivacy';
import {
	trackerMemoryPressureSchema,
	trackerUtilizationSchema
} from '$reports/lib/projects-sessions/project-overview/trackerReadTargets';
import { trackerFleetQuotaUsage } from '../../../../../../src/utils/projects-sessions/trackerQuotaUsageSchema';
import { parseHomePayload } from './homePayload';

const text = (max: number) =>
	z
		.string()
		.max(max)
		.transform((value) => sanitizeText(value));
const short = text(200);
const time = z.string().datetime();
const count = z.number().int().min(0).max(1_000_000);

const row = z.object({
	key: text(300),
	itemId: z.string().min(1).max(200),
	runId: z.number().int().positive().optional(),
	title: text(500),
	state: z
		.enum(['running', 'offline', 'queued', 'blocked', 'no-run', 'finished'])
		.transform((state) => (state === 'no-run' ? ('blocked' as const) : state)),
	outcome: short.nullable(),
	status: z.enum(['open', 'in_progress', 'blocked', 'done']),
	stage: z.enum(['idea', 'detail', 'design', 'build']).nullable(),
	// Older Mac apps send no milestone; they show none rather than failing the overview.
	now: text(300)
		.nullish()
		.transform((value) => value ?? null),
	launchHold: z.object({ until: time.nullable() }).optional(),
	owner: short.nullable(),
	computer: short.nullable(),
	model: short.nullable(),
	taskType: short.nullable().optional(),
	startedAt: time.nullable(),
	updatedAt: time
});

const project = z.object({
	agent: short,
	running: count,
	totalRows: count.optional(),
	blockedRows: count.optional(),
	waitingRows: count.optional(),
	counts: z.object({ open: count, in_progress: count, blocked: count, done: count }),
	rows: z.array(row).max(100),
	updatedAt: time
});

const boardColumn = z.enum(['todo', 'progress', 'blocked', 'done']);

const board = z.object({
	cards: z
		.array(
			z.object({
				column: boardColumn,
				project: short,
				row,
				priority: z.enum(['urgent', 'normal', 'low']).optional(),
				due: time.nullish(),
				pr: z
					.object({
						number: z.number().int().positive(),
						url: z
							.string()
							.max(300)
							.regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/),
						merged: z.literal(true).optional()
					})
					.optional(),
				notes: z
					.array(z.object({ at: time, text: text(300) }))
					.max(3)
					.optional()
			})
		)
		.max(8000),
	counts: z
		.array(z.object({ project: short, todo: count, progress: count, blocked: count, done: count }))
		.max(400)
});

const liveOverview = z.object({
	// A board this Hub cannot read is dropped; the rows still draw one.
	board: board.optional().catch(undefined),
	readAt: time,
	projects: z.array(project).max(200),
	machines: z
		.array(
			z.object({
				name: short,
				status: z.enum(['ok', 'busy', 'overloaded', 'offline']),
				remoteRuns: count.optional(),
				agentCount: count.optional(),
				modelProcessCount: count.optional().catch(undefined),
				testRunnerCount: count.optional().catch(undefined),
				reasons: z.array(short).max(12).optional(),
				resources: z
					.object({
						ramAvailableMB: z.number().nonnegative().optional(),
						ramTotalMB: z.number().positive().optional(),
						memoryPressure: trackerMemoryPressureSchema.optional().catch(undefined),
						cores: z.number().int().positive().optional(),
						loadOne: z.number().nonnegative().optional(),
						diskFreeGB: z.number().nonnegative().optional()
					})
					.optional(),
				sessions: z
					.array(z.object({ key: text(300), title: text(500), origin: short.nullable() }))
					.max(100)
					.optional(),
				utilization: trackerUtilizationSchema.optional()
			})
		)
		.max(200),
	hiddenRuns: count,
	runningAgentCount: count.optional(),
	omittedRows: count
});

const scorecardRowSchema = z.object({
	arm: short,
	model: short,
	effort: short.nullable(),
	label: text(160),
	taskKind: short,
	runs: count,
	tasks: count,
	doneTasks: count,
	donePct: z.number().nullable(),
	firstTryPct: z.number().nullable(),
	medianTimeToDoneMs: z.number().nullable(),
	medianActiveMs: z.number().nullable(),
	medianWaitingMs: z.number().nullable(),
	medianTokensPerDoneTask: z.number().nullable(),
	estWeeklyPctPerDoneTask: z.number().nullable(),
	medianCostUsdPerDoneTask: z.number().nullable(),
	confidence: z.enum(['low', 'medium', 'high'])
});

const modelScorecardSchema = z.object({
	generatedAt: short,
	mock: z.boolean(),
	groupedByKind: z.boolean(),
	rows: z.array(scorecardRowSchema).max(60),
	dataSources: z.array(text(200)).max(20),
	limitations: z.array(text(300)).max(20)
});

/**
 * What a linked computer answered over the encrypted connection. Only this path reads the live
 * overview: the stored Home is parsed without it, so a copy on the Hub can never hold one. An
 * overview this Hub cannot read is dropped and the rest of Home stays.
 */
export function parseLinkedHome(value: unknown) {
	const snapshot = parseHomePayload(value);
	const live = z.object({ liveOverview }).safeParse(value);
	// Usage counts and model scorecard this Hub cannot read are dropped the same way.
	const usage = z.object({ quotaUsage: trackerFleetQuotaUsage }).safeParse(value);
	const scorecard = z.object({ modelScorecard: modelScorecardSchema }).safeParse(value);
	const withLive = live.success ? { ...snapshot, liveOverview: live.data.liveOverview } : snapshot;
	const withUsage = usage.success ? { ...withLive, quotaUsage: usage.data.quotaUsage } : withLive;
	return scorecard.success
		? { ...withUsage, modelScorecard: scorecard.data.modelScorecard }
		: withUsage;
}

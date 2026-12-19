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
const mapCount = count.nullable();
const mapUrl = text(300);
const mapProgress = z.object({
	done: mapCount,
	total: mapCount,
	working: mapCount,
	blocked: mapCount,
	checkedAt: time.nullable(),
	error: text(300).nullable(),
	failedAt: time.nullable()
});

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
	updatedAt: time,
	map: mapUrl.optional(),
	mapProgress: mapProgress.optional()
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

export const boardCardPayload = z.object({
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
		.optional(),
	map: mapUrl.optional(),
	mapProgress: mapProgress.optional()
});

const board = z.object({
	cards: z.array(boardCardPayload).max(8000),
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

/**
 * What a linked computer answered over the encrypted connection. Only this path reads the live
 * overview: the stored Home is parsed without it, so a copy on the Hub can never hold one. An
 * overview this Hub cannot read is dropped and the rest of Home stays.
 */
export function parseLinkedHome(value: unknown) {
	const snapshot = parseHomePayload(value);
	const live = z.object({ liveOverview }).safeParse(value);
	// Usage counts this Hub cannot read are dropped the same way.
	const usage = z.object({ quotaUsage: trackerFleetQuotaUsage }).safeParse(value);
	const home = live.success ? { ...snapshot, liveOverview: live.data.liveOverview } : snapshot;
	return usage.success ? { ...home, quotaUsage: usage.data.quotaUsage } : home;
}

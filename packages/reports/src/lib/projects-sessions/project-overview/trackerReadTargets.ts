// @harness-uid u_jbitb4ddsm
import { z } from 'zod';
const TRACKER_ORIGIN = 'http://127.0.0.1:7701';
export const TRACKER_TIMEOUT_MS = 1500;

/** The only tracker reads the overview may issue. Each is a fixed GET path on the local API. */
export const TRACKER_GET_URLS = {
	chatSessions: `${TRACKER_ORIGIN}/chat-sessions`,
	items: `${TRACKER_ORIGIN}/items?status=all&limit=-1`,
	homeRuns: `${TRACKER_ORIGIN}/runs?limit=500&include_active=1`,
	runs: `${TRACKER_ORIGIN}/runs?limit=500`,
	machines: `${TRACKER_ORIGIN}/machines`,
	status: `${TRACKER_ORIGIN}/status`,
	quotaUsage: `${TRACKER_ORIGIN}/quota-usage`,
	providerPreference: `${TRACKER_ORIGIN}/autolaunch/preference`
} as const;

// Discard private provider metadata before projecting any Home data.
export const trackerChats = z.array(
	z.object({
		id: z.uuid(),
		item_id: z.string().regex(/^[a-z0-9]{10}$/),
		role: z.enum(['chat', 'cos']),
		state: z.enum(['active', 'stopped']),
		model: z.string().min(1).max(128),
		node: z.string().min(1).max(200)
	})
);

export const ITEM_STATUSES: ReadonlySet<string> = new Set([
	'open',
	'in_progress',
	'blocked',
	'done',
	'ignored'
]);
export const MACHINE_STATUSES: ReadonlySet<string> = new Set([
	'ok',
	'busy',
	'overloaded',
	'offline'
]);

const percent = z.number().int().min(0).max(100);
export const trackerUtilizationSchema = z.strictObject({
	actual: z.strictObject({ cpu: percent.nullable(), ram: percent }),
	target: z.strictObject({ cpu: percent, ram: percent })
});

export const trackerMemoryPressureSchema = z.enum(['normal', 'warn', 'critical']);
export const trackerMachineRamSchema = z.object({
	available_mb: z.number().nonnegative(),
	total_mb: z.number().positive(),
	pressure: trackerMemoryPressureSchema.optional().catch(undefined)
});
const processCount = z.int().min(0).max(500_000);
export const trackerMachineAgentsSchema = z.object({
	claude: processCount,
	codex: processCount,
	test_runners: processCount
});

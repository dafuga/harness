// @harness-uid u_jbitb4ddsm
import { z } from 'zod';
const TRACKER_ORIGIN = 'http://127.0.0.1:7701';
export const TRACKER_TIMEOUT_MS = 1500;

/** The only tracker reads the overview may issue. Each is a fixed GET path on the local API. */
export const TRACKER_GET_URLS = {
	items: `${TRACKER_ORIGIN}/items?status=all&limit=-1`,
	/** Open flags only. The full list is tens of megabytes, mostly old notes. */
	flagged: `${TRACKER_ORIGIN}/items?flagged=1&limit=-1`,
	plans: `${TRACKER_ORIGIN}/items?kind=plan&status=all&limit=-1`,
	chiefChat: `${TRACKER_ORIGIN}/items?kind=plan&agent=cos&status=all&limit=-1`,
	homeItems: `${TRACKER_ORIGIN}/home-items`,
	reminderItems: `${TRACKER_ORIGIN}/reminder-items`,
	homeDetails: `${TRACKER_ORIGIN}/home-details`,
	/** Ids and titles of what may not be shown or named, including deleted items. */
	hidden: `${TRACKER_ORIGIN}/hidden-items`,
	homeRuns: `${TRACKER_ORIGIN}/runs?limit=500&include_active=1`,
	runs: `${TRACKER_ORIGIN}/runs?limit=500`,
	machines: `${TRACKER_ORIGIN}/machines`,
	status: `${TRACKER_ORIGIN}/status`,
	quotaUsage: `${TRACKER_ORIGIN}/quota-usage`,
	providerPreference: `${TRACKER_ORIGIN}/autolaunch/preference`
} as const;

/** @pure The address of one item's own steps, or null for text that is no item id. */
export function trackerStepsUrl(id: string): string | null {
	const query = `parent=${id}&status=all&limit=-1`;
	return trackerItemUrl(id) && `${TRACKER_ORIGIN}/items?${query}`;
}

/** @pure One item's own address, or null for text that is no item id. */
export function trackerItemUrl(id: string): string | null {
	return /^[a-z0-9-]{1,200}$/i.test(id) ? `${TRACKER_ORIGIN}/items/${id}` : null;
}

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

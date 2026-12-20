// @harness-uid u_nves237tvx
import { z } from 'zod';
import type { MachineStatus } from './projectOverview.types';
import type * as Tracker from './projectOverviewTracker.types';
import {
	TRACKER_GET_URLS,
	trackerItemUrl,
	trackerStepsUrl,
	MACHINE_STATUSES,
	trackerMachineAgentsSchema,
	trackerMachineRamSchema,
	trackerUtilizationSchema
} from './trackerReadTargets';
import { parseTrackerItem } from './parseTrackerItem';
import { asList, asRecord, oneOf, optionalText, requiredText } from './trackerFieldValues';
import { trackerRunDetail } from './projectOverviewRunDetail';
import { getTrackerJson } from './trackerJsonRead';
import { readTrackerPreference } from './readTrackerPreference';

// Home reads the full item list and active runs. Leave time for the linked device to send it.
const homeTrackerReadMs = 8000;

/** Read and validate items, runs and machines. The native tracker exposes machines in /status. */
export async function readTrackerSources(
	fetcher: typeof fetch,
	includeHomeFields = false,
	timeoutMs: number | undefined = includeHomeFields ? homeTrackerReadMs : undefined
): Promise<Tracker.TrackerSources> {
	const [items, runs, machines, providerPreference] = await Promise.all([
		getTrackerJson(fetcher, TRACKER_GET_URLS.items, timeoutMs),
		getTrackerJson(
			fetcher,
			includeHomeFields ? TRACKER_GET_URLS.homeRuns : TRACKER_GET_URLS.runs,
			timeoutMs
		),
		getTrackerJson(fetcher, TRACKER_GET_URLS.machines, timeoutMs),
		includeHomeFields ? readTrackerPreference(fetcher) : undefined
	]);
	return {
		...(providerPreference && { providerPreference }),
		items: asList(items, 'items').map((item) => parseTrackerItem(item, includeHomeFields)),
		runs: asList(runs, 'runs').map((run) => parseRun(run, includeHomeFields)),
		machines: asList(machines, 'machines').map((machine) =>
			parseMachine(machine, includeHomeFields)
		)
	};
}

/** One short fixed list of items with their Home fields, instead of every item there is. */
export async function readTrackerList(
	fetcher: typeof fetch,
	list: 'flagged' | 'plans' | 'chiefChat'
): Promise<Tracker.TrackerItemRecord[]> {
	return readItems(fetcher, TRACKER_GET_URLS[list]);
}

/** The steps of one plan. None for text that is no item id. */
export async function readTrackerSteps(
	fetcher: typeof fetch,
	planId: string
): Promise<Tracker.TrackerItemRecord[]> {
	const url = trackerStepsUrl(planId);
	return url ? readItems(fetcher, url) : [];
}

async function readItems(fetcher: typeof fetch, url: string) {
	const items = await getTrackerJson(fetcher, url, homeTrackerReadMs);
	return asList(items, 'items').map((item) => parseTrackerItem(item, true));
}

/** One item with its Home fields. Null for text that is no id, or only the start of one. */
export async function readTrackerItem(
	fetcher: typeof fetch,
	id: string
): Promise<Tracker.TrackerItemRecord | null> {
	const url = trackerItemUrl(id);
	if (!url) return null;
	const item = parseTrackerItem(await getTrackerJson(fetcher, url, homeTrackerReadMs), true);
	return item.id === id ? item : null;
}

/** The runs and computers alone, for work whose items are already known. */
export async function readTrackerActivity(
	fetcher: typeof fetch
): Promise<Pick<Tracker.TrackerSources, 'runs' | 'machines'>> {
	const [runs, machines] = await Promise.all([
		getTrackerJson(fetcher, TRACKER_GET_URLS.homeRuns, homeTrackerReadMs),
		getTrackerJson(fetcher, TRACKER_GET_URLS.machines, homeTrackerReadMs)
	]);
	return {
		runs: asList(runs, 'runs').map((run) => parseRun(run, true)),
		machines: asList(machines, 'machines').map((machine) => parseMachine(machine, true))
	};
}

function parseRun(
	value: Tracker.TrackerRunDetailValue,
	includeHomeFields: boolean
): Tracker.TrackerRunRecord {
	const row = asRecord(value, 'run');
	const ended = row.ended_at ?? null;
	if (ended !== null && (typeof ended !== 'number' || !Number.isFinite(ended)))
		throw new Error('malformed run ended_at');
	if (typeof row.id !== 'number' || !Number.isInteger(row.id)) throw new Error('malformed run id');
	return {
		id: row.id,
		node: optionalText(row.node, 'run node'),
		item_id: requiredText(row.item_id, 'run item_id'),
		state: requiredText(row.state, 'run state'),
		ended_at: ended,
		...(includeHomeFields ? trackerRunDetail(row) : {})
	};
}

const remoteRefs = z.array(z.object({ node: z.string().min(1).max(128), id: z.int().positive() }));
const nonnegative = z.number().nonnegative();
const diskRow = z.object({ mount: z.string(), free_gb: nonnegative });

function parseMachine(
	value: Tracker.TrackerRunDetailValue,
	includeHomeFields: boolean
): Tracker.TrackerMachineRecord {
	const row = asRecord(value, 'machine');
	const remoteRuns = z.int().min(0).max(1_000_000).safeParse(row.remote_runs).data;
	const utilization = trackerUtilizationSchema.safeParse(row.utilization).data;
	const agents = includeHomeFields && trackerMachineAgentsSchema.safeParse(row.agents).data;
	return {
		remoteRuns,
		...(utilization && { utilization }),
		node: requiredText(row.node, 'machine node'),
		status: oneOf(row.status, MACHINE_STATUSES, 'machine status') as MachineStatus,
		...(includeHomeFields && {
			remoteRunRefs: remoteRefs.safeParse(row.remote_run_refs).data,
			reasons: z.array(z.string()).safeParse(row.reasons).data?.slice(0, 12),
			resources: machineResources(row)
		}),
		...(agents && {
			modelProcessCount: agents.claude + agents.codex,
			testRunnerCount: agents.test_runners
		})
	};
}

function machineResources(row: Record<string, Tracker.TrackerRunDetailValue>) {
	const memory = trackerMachineRamSchema.safeParse(row.ram).data;
	const disks = z.array(diskRow).safeParse(row.disks).data;
	const root = disks?.find(({ mount }) => mount === '/') ?? disks?.[0];
	const cores = z.int().positive().safeParse(row.cores).data;
	const load = z.array(nonnegative).safeParse(row.load).data;
	return {
		ramAvailableMB: memory?.available_mb,
		ramTotalMB: memory?.total_mb,
		memoryPressure: memory?.pressure,
		cores,
		loadOne: load?.[0],
		diskFreeGB: root?.free_gb
	};
}

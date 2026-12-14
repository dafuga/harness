// @harness-uid u_nves237tvx
import type { TrackerAttachmentListingSource } from '../../../../../../src/utils/projects-sessions/trackerAttachment.types';
import { trackerAttachmentFields } from '../../../../../../src/utils/projects-sessions/trackerAttachments';
import {
	trackerPlanningSchema,
	trackerStageSchema
} from '../../../../../../src/utils/projects-sessions/trackerPlanning';
import { readHomeAskConfirm, readHomeAskOptions } from '../hub-home/homeAskOptions';
import type { HomeAskInput } from '../hub-home/hubHome.types';
import { z } from 'zod';
import type { MachineStatus } from './projectOverview.types';
import type * as Tracker from './projectOverviewTracker.types';
import {
	TRACKER_GET_URLS,
	trackerItemUrl,
	trackerStepsUrl,
	ITEM_STATUSES,
	MACHINE_STATUSES,
	trackerMachineAgentsSchema,
	trackerMachineRamSchema,
	trackerUtilizationSchema
} from './trackerReadTargets';
import { trackerRunDetail } from './projectOverviewRunDetail';
import { getTrackerJson } from './trackerJsonRead';
import { readTrackerPreference } from './readTrackerPreference';

// Home reads the full item list and active runs. Leave time for the linked device to send it.
const homeTrackerReadMs = 8000;

/** Read and validate items, runs and machines. The native tracker exposes machines in /status. */
export async function readTrackerSources(
	fetcher: typeof fetch,
	includeHomeFields = false
): Promise<Tracker.TrackerSources> {
	const timeoutMs = includeHomeFields ? homeTrackerReadMs : undefined;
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
		items: asList(items, 'items').map((item) => parseItem(item, includeHomeFields)),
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
	return asList(items, 'items').map((item) => parseItem(item, true));
}

/** One item with its Home fields. Null for text that is no id, or only the start of one. */
export async function readTrackerItem(
	fetcher: typeof fetch,
	id: string
): Promise<Tracker.TrackerItemRecord | null> {
	const url = trackerItemUrl(id);
	if (!url) return null;
	const item = parseItem(await getTrackerJson(fetcher, url, homeTrackerReadMs), true);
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

function parseItem(value: unknown, includeHomeFields: boolean): Tracker.TrackerItemRecord {
	const row = asRecord(value, 'item');
	return {
		id: requiredText(row.id, 'item id'),
		title: requiredText(row.title, 'item title'),
		...itemStatus(row.status, includeHomeFields),
		updated_at: requiredTime(row.updated_at, 'item updated_at'),
		due: optionalTime(row.due, 'item due'),
		agent: optionalText(row.agent, 'item agent'),
		sensitive: optionalBoolean(row.sensitive, 'item sensitive'),
		deleted: optionalBoolean(row.deleted, 'item deleted'),
		blocked_reason: optionalText(row.blocked_reason, 'item blocked_reason'),
		needs_daniel: optionalBoolean(row.needs_daniel, 'item needs_daniel'),
		resolved: optionalBoolean(row.resolved, 'item resolved'),
		question: optionalText(row.question, 'item question'),
		area_claim: optionalText(row.area_claim, 'item area_claim'),
		notes_log: optionalNotes(row.notes_log),
		...askFields(row),
		...(includeHomeFields ? homeFields(row) : {})
	};
}

/** On Home an unknown status must not hide the item, or fail the whole list: it counts as open. */
function itemStatus(
	value: unknown,
	includeHomeFields: boolean
): Pick<Tracker.TrackerItemRecord, 'status' | 'unknownStatus'> {
	if (includeHomeFields && typeof value === 'string' && !ITEM_STATUSES.has(value))
		return { status: 'open', unknownStatus: true };
	return { status: oneOf(value, ITEM_STATUSES, 'item status') as Tracker.TrackerItemStatus };
}

function askFields(row: Record<string, unknown>): Partial<Tracker.TrackerItemRecord> {
	const options = readHomeAskOptions(row.options as HomeAskInput);
	const confirm = readHomeAskConfirm(row.confirm as HomeAskInput);
	const askedAt = optionalTime(row.asked_at, 'item asked_at');
	return {
		...(options.length && { options }),
		...(options.length && confirm && { confirm }),
		...(askedAt && { askedAt }),
		...trackerAttachmentFields(row.attachments as TrackerAttachmentListingSource)
	};
}

const scheduleHold = z.object({
	reason: z.string().min(1).max(200),
	until: z.iso.datetime().nullable()
});

function homeFields(row: Record<string, unknown>): Partial<Tracker.TrackerItemRecord> {
	return {
		project: typeof row.project === 'string' ? row.project : null,
		kind: optionalText(row.kind, 'item kind'),
		parent: optionalText(row.parent, 'item parent'),
		computer: optionalText(row.computer, 'item computer'),
		model: optionalText(row.model, 'item model'),
		taskType: optionalText(row.task_type, 'item task_type'),
		occurrence: optionalTime(row.occurrence, 'item occurrence'),
		recurring: row.recurring === true || Boolean(row.every),
		remindAt: optionalTime(row.remind_at, 'item remind_at'),
		every: optionalText(row.every, 'item every'),
		parkedUntil: optionalTime(row.parked_until, 'item parked_until'),
		heldForReview: Boolean(row.review_status),
		scheduleOff: row.schedule_off === true || row.schedule_off === 1,
		scheduleHold: scheduleHold.safeParse(row.schedule_hold).data,
		priority: optionalText(row.priority, 'item priority'),
		owner: typeof row.owner === 'string' ? row.owner : null,
		launchRequested: Boolean(row.auto),
		launchToken: typeof row.auto === 'string' ? row.auto : null,
		answer: typeof row.answer === 'string' ? row.answer : null,
		answeredAt: optionalTime(row.answered_at, 'item answered_at'),
		stage: trackerStageSchema.safeParse(row.stage).data ?? null,
		planning: trackerPlanningSchema.safeParse(row.planning).data
	};
}

function parseRun(value: unknown, includeHomeFields: boolean): Tracker.TrackerRunRecord {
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

function parseMachine(value: unknown, includeHomeFields: boolean): Tracker.TrackerMachineRecord {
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

function machineResources(row: Record<string, unknown>) {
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

function optionalNotes(value: unknown): Tracker.TrackerItemRecord['notes_log'] {
	if (value === undefined || value === null) return undefined;
	return asList(value, 'notes_log').map((note) => {
		const row = asRecord(note, 'note');
		return { at: requiredTime(row.at, 'note at'), text: requiredText(row.text, 'note text') };
	});
}
function asList(value: unknown, name: string): unknown[] {
	if (!Array.isArray(value)) throw new Error(`malformed tracker ${name}`);
	return value;
}
function asRecord(value: unknown, name: string): Record<string, unknown> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new Error(`malformed tracker ${name}`);
	}
	return value as Record<string, unknown>;
}
function requiredText(value: unknown, name: string): string {
	if (typeof value !== 'string' || value.length === 0) throw new Error(`malformed ${name}`);
	return value;
}
function optionalText(value: unknown, name: string): string | null | undefined {
	if (value === undefined || value === null) return value;
	return requiredText(value, name);
}
function optionalBoolean(value: unknown, name: string): boolean | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'boolean') throw new Error(`malformed ${name}`);
	return value;
}
function requiredTime(value: unknown, name: string): string {
	const text = requiredText(value, name);
	if (Number.isNaN(Date.parse(text))) throw new Error(`malformed ${name}`);
	return text;
}
function optionalTime(value: unknown, name: string): string | null | undefined {
	if (value === undefined || value === null) return value;
	return requiredTime(value, name);
}
function oneOf(value: unknown, allowed: ReadonlySet<string>, name: string): string {
	const text = requiredText(value, name);
	if (!allowed.has(text)) throw new Error(`unknown ${name}`);
	return text;
}

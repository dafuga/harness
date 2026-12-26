// @harness-uid u_zzarmdgcjo
import type { z } from 'zod';
import {
	boardReadInput,
	plainReadInput,
	projectPartsReadInput,
	taskReadInput
} from '$reports/lib/projects-sessions/hub-home/homeReadInputs';
import { readAgents } from '$reports/lib/projects-sessions/hub-home/readAgents';
import { readChiefMessages } from '$reports/lib/projects-sessions/hub-home/readChiefMessages';
import {
	hiddenItems,
	readHiddenItems
} from '$reports/lib/projects-sessions/hub-home/readHiddenItems';
import { readOpenAsks } from '$reports/lib/projects-sessions/hub-home/readOpenAsks';
import { readPlans } from '$reports/lib/projects-sessions/hub-home/readPlans';
import { readProjectParts } from '$reports/lib/projects-sessions/hub-home/readProjectParts';
import { readReminders } from '$reports/lib/projects-sessions/hub-home/readReminders';
import { readShownChat } from '$reports/lib/projects-sessions/hub-home/readShownChat';
import { readShownFlagged } from '$reports/lib/projects-sessions/hub-home/readShownFlagged';
import { readShownPlans } from '$reports/lib/projects-sessions/hub-home/readShownPlans';
import { readShownTask } from '$reports/lib/projects-sessions/hub-home/readShownTask';
import { readTaskDetail } from '$reports/lib/projects-sessions/hub-home/readTaskDetail';
import { readTasksBoard } from '$reports/lib/projects-sessions/hub-home/readTasksBoard';
import { shareSources } from '$reports/lib/projects-sessions/hub-home/shareSources';
import type { SharedSources } from '$reports/lib/projects-sessions/hub-home/shareSources.types';
import { guardHidden } from '$reports/lib/projects-sessions/hub-home/hiddenGuard';
import { cosChatItem } from '$reports/lib/projects-sessions/hub-home/homeTrackerThread';
import type {
	HomeAgentsRead,
	HomeProjectPartsSource,
	HomeReadResult,
	HomeTasksBoardRead
} from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import { getTrackerJson } from '$reports/lib/projects-sessions/project-overview/trackerJsonRead';
import { TRACKER_GET_URLS } from '$reports/lib/projects-sessions/project-overview/trackerReadTargets';
import {
	asList,
	asRecord
} from '$reports/lib/projects-sessions/project-overview/trackerFieldValues';
import { parseTrackerItem } from '$reports/lib/projects-sessions/project-overview/parseTrackerItem';
import { TrackerReadError } from '$reports/lib/projects-sessions/project-overview/TrackerReadError';
import { readTrackerActivity } from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker';
import type {
	TrackerItemRecord,
	TrackerSources
} from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker.types';
import { RemoteFailure } from '../../../../../../remote/src/index';
import { homeReadVersion } from '../../../../../../remote/src/models/networking-security/RemoteValues';

/** One thin handler: the input and its version are checked, then one operation runs. */
function handler<S extends z.ZodType<{ version: number }>, T extends object>(
	schema: S,
	operation: (input: z.output<S>) => Promise<T>
) {
	return async (input: Record<string, unknown>) => {
		const request = schema.safeParse(input);
		if (!request.success) throw new RemoteFailure('invalid-message');
		if (request.data.version !== homeReadVersion) throw new RemoteFailure('unknown-method');
		return { version: homeReadVersion, ...(await operation(request.data)) };
	};
}

/** What is hidden now; null when the Tracker cannot say, and then nothing is answered. */
const readGuard = (fetcher: typeof fetch) => readHiddenItems(fetcher).then(guardHidden, () => null);

/** Share only the runs and machines. Every list checks current items and privacy anew. */
export function shareHomeSources(fetcher: typeof fetch = fetch) {
	return shareSources(() => readTrackerActivity(fetcher));
}

function matchesSelection(items: TrackerItemRecord[], ids: string[]) {
	return items.length === ids.length && items.every((item, i) => item.id === ids[i]);
}

async function narrowItems(fetcher: typeof fetch, url: string, ids?: string[]) {
	try {
		const target = ids ? url + '?ids=' + encodeURIComponent(ids.join(',')) : url;
		const value = await getTrackerJson(fetcher, target, 8000);
		const batch = ids ? asRecord(value, 'details') : undefined;
		const items = asList(batch ? batch.items : value, 'items').map((row) =>
			parseTrackerItem(row, true)
		);
		if (ids && !matchesSelection(items, ids)) return null;
		return { items, guard: batch && guardHidden(hiddenItems.parse(batch.hidden)) };
	} catch (error) {
		if (error instanceof TrackerReadError && error.status === 404)
			throw new RemoteFailure('unknown-method');
		return null;
	}
}

/* Use the same current privacy filter and project identity as linked board cards. */
export async function showsWorkProject(fetcher: typeof fetch, project: string) {
	const [index, guard] = await Promise.all([
		narrowItems(fetcher, TRACKER_GET_URLS.homeItems),
		readGuard(fetcher)
	]);
	return (
		!!index &&
		!!guard &&
		guard.clean(index.items).some((item) => (item.project || item.agent) === project)
	);
}

function selectedIds(list: HomeTasksBoardRead | HomeAgentsRead, items: TrackerItemRecord[]) {
	if ('columns' in list)
		return list.columns.flatMap((column) => column.cards.map((card) => card.row.itemId));
	const ids = new Set(list.agents.flatMap((agent) => (agent.itemId ? [agent.itemId] : [])));
	const chat = cosChatItem(items);
	if (chat && list.agents.some((agent) => agent.id === 'cos')) ids.add(chat.id);
	return [...ids];
}

async function readSelection(
	fetcher: typeof fetch,
	shared: SharedSources<Pick<TrackerSources, 'runs' | 'machines'>>
) {
	const [index, activity, guard] = await Promise.all([
		narrowItems(fetcher, TRACKER_GET_URLS.homeItems),
		shared.read(),
		readGuard(fetcher)
	]);
	return index && activity && guard && { items: index.items, activity, guard };
}

/** Select with the actual page and agent rules before loading notes or inferred task types. */
async function withDetails<T extends HomeTasksBoardRead | HomeAgentsRead>(
	fetcher: typeof fetch,
	shared: SharedSources<Pick<TrackerSources, 'runs' | 'machines'>>,
	project: (data: {
		sources: () => Promise<TrackerSources>;
		now: () => number;
	}) => Promise<HomeReadResult<T>>,
	retryBoard: boolean
): Promise<HomeReadResult<T>> {
	const initial = await readSelection(fetcher, shared);
	if (!initial) return { status: 'unavailable' };
	const { items, activity, guard } = initial;
	const time = Date.now();
	const now = () => time;
	const clean = guard.cleanSources({ ...activity, items }, time);
	const first = await project({ sources: async () => clean, now });
	if (first.status !== 'ready') return first;
	const ids = selectedIds(first, clean.items);
	if (!ids.length) return first;
	const batch = await narrowItems(fetcher, TRACKER_GET_URLS.homeDetails, ids);
	if (!batch?.guard) return { status: 'unavailable' };
	const byId = new Map(batch.items.map((item) => [item.id, item]));
	const full = items.map((item) => byId.get(item.id) ?? item);
	const checked = batch.guard.cleanSources({ ...activity, items: full }, time);
	const result = await project({ sources: async () => checked, now });
	// A change during the read could bring a different, incomplete card onto this page.
	if (result.status !== 'ready') return result;
	if (selectedIds(result, checked.items).every((id) => byId.has(id))) return result;
	if (!retryBoard) return { status: 'unavailable' };
	shared.expire();
	return withDetails(fetcher, shared, project, false);
}

/**
 * The Home operations this Mac answers one at a time over the encrypted device connection. Each
 * returns that operation's data only. Short lists are read when asked; nothing is stored.
 */
export function createHomeReads(
	fetcher: typeof fetch = fetch,
	shared = shareHomeSources(fetcher),
	projectParts: () => Promise<HomeProjectPartsSource[] | null> = () => Promise.resolve(null)
) {
	const now = () => Date.now();
	const items = () =>
		cleaned(
			narrowItems(fetcher, TRACKER_GET_URLS.reminderItems).then((list) => list?.items ?? null)
		);
	const cleaned = async (read: Promise<TrackerItemRecord[] | null>) => {
		const [own, guard] = await Promise.all([read, readGuard(fetcher)]);
		return own && guard && guard.clean(own);
	};
	const task = async (itemId: string) => {
		const [own, guard] = await Promise.all([readShownTask(fetcher, itemId), readGuard(fetcher)]);
		return (
			own && guard && { ...own, items: guard.clean(own.items), runs: guard.cleanRuns(own.runs) }
		);
	};
	return {
		homeOpenAsks: handler(plainReadInput, () =>
			readOpenAsks({ items: () => cleaned(readShownFlagged(fetcher)), now })
		),
		homeTasksBoard: handler(boardReadInput, (input) =>
			withDetails(
				fetcher,
				shared,
				(data) => readTasksBoard(data, 'column' in input ? input : undefined),
				true
			)
		),
		homeTaskDetail: handler(taskReadInput, ({ itemId }) =>
			readTaskDetail({ sources: () => task(itemId), now })
		),
		homeChiefMessages: handler(plainReadInput, () =>
			readChiefMessages({ items: () => cleaned(readShownChat(fetcher)), now })
		),
		homeReminders: handler(plainReadInput, () => readReminders({ items, now })),
		homeAgents: handler(plainReadInput, () => withDetails(fetcher, shared, readAgents, false)),
		homePlans: handler(plainReadInput, () =>
			readPlans({ items: () => cleaned(readShownPlans(fetcher)), now })
		),
		homeProjectParts: handler(projectPartsReadInput, (input) =>
			readProjectParts(
				{ sources: projectParts, now },
				'projectId' in input ? { projectId: input.projectId } : undefined
			)
		)
	};
}

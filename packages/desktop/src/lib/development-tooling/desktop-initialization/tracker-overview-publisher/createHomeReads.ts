// @harness-uid u_zzarmdgcjo
import type { z } from 'zod';
import {
	boardReadInput,
	plainReadInput,
	taskReadInput
} from '$reports/lib/projects-sessions/hub-home/homeReadInputs';
import { readAgents } from '$reports/lib/projects-sessions/hub-home/readAgents';
import { readChiefMessages } from '$reports/lib/projects-sessions/hub-home/readChiefMessages';
import { readHiddenItems } from '$reports/lib/projects-sessions/hub-home/readHiddenItems';
import { readOpenAsks } from '$reports/lib/projects-sessions/hub-home/readOpenAsks';
import { readPlans } from '$reports/lib/projects-sessions/hub-home/readPlans';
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
import { readTrackerSources } from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker';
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

/** The one full read the lists share. What is hidden is taken out before any of them sees it. */
export function shareHomeSources(fetcher: typeof fetch = fetch): SharedSources<TrackerSources> {
	return shareSources(async () => {
		const [all, guard] = await Promise.all([readTrackerSources(fetcher, true), readGuard(fetcher)]);
		return guard && guard.cleanSources(all, Date.now());
	});
}

/**
 * The Home operations this Mac answers one at a time over the encrypted device connection. Each
 * returns that operation's data only. Short lists are read when asked; nothing is stored.
 */
export function createHomeReads(
	fetcher: typeof fetch = fetch,
	shared: SharedSources<TrackerSources> = shareHomeSources(fetcher)
) {
	const now = () => Date.now();
	const sources = () => shared.read();
	const items = async () => (await sources())?.items ?? null;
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
			readTasksBoard({ sources, now }, 'column' in input ? input : undefined)
		),
		homeTaskDetail: handler(taskReadInput, ({ itemId }) =>
			readTaskDetail({ sources: () => task(itemId), now })
		),
		homeChiefMessages: handler(plainReadInput, () =>
			readChiefMessages({ items: () => cleaned(readShownChat(fetcher)), now })
		),
		homeReminders: handler(plainReadInput, () => readReminders({ items, now })),
		homeAgents: handler(plainReadInput, () => readAgents({ sources, now })),
		homePlans: handler(plainReadInput, () =>
			readPlans({ items: () => cleaned(readShownPlans(fetcher)), now })
		)
	};
}

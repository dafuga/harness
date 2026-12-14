// @harness-uid u_zzarmdgcjo
import type { z } from 'zod';
import {
	boardReadInput,
	plainReadInput,
	taskReadInput
} from '$reports/lib/projects-sessions/hub-home/homeReadInputs';
import { readAgents } from '$reports/lib/projects-sessions/hub-home/readAgents';
import { readChiefMessages } from '$reports/lib/projects-sessions/hub-home/readChiefMessages';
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
import { shownItems } from '$reports/lib/projects-sessions/hub-home/shownItems';
import { visibleTrackerItems } from '$reports/lib/projects-sessions/hub-home/homeTrackerProjection';
import { readTrackerSources } from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker';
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

/** The one full read that the board, agents and reminders share. */
export function shareHomeSources(fetcher: typeof fetch = fetch): SharedSources {
	return shareSources(() => readTrackerSources(fetcher, true));
}

/**
 * The Home operations this Mac answers one at a time over the encrypted device connection. Each
 * returns that operation's data only. Short lists are read when asked; nothing is stored.
 */
export function createHomeReads(
	fetcher: typeof fetch = fetch,
	shared: SharedSources = shareHomeSources(fetcher)
) {
	const now = () => Date.now();
	const sources = async () => {
		const all = await shared.read();
		return all && { ...all, items: shownItems(all.items) };
	};
	const visible = async () => {
		const all = await shared.read();
		return all && visibleTrackerItems(all);
	};
	return {
		homeOpenAsks: handler(plainReadInput, () =>
			readOpenAsks({ items: () => readShownFlagged(fetcher), now })
		),
		homeTasksBoard: handler(boardReadInput, (input) =>
			readTasksBoard({ sources, now }, 'column' in input ? input : undefined)
		),
		homeTaskDetail: handler(taskReadInput, ({ itemId }) =>
			readTaskDetail({ sources: () => readShownTask(fetcher, itemId), now })
		),
		homeChiefMessages: handler(plainReadInput, () =>
			readChiefMessages({ items: () => readShownChat(fetcher), now })
		),
		homeReminders: handler(plainReadInput, () => readReminders({ items: visible, now })),
		homeAgents: handler(plainReadInput, () => readAgents({ sources, now })),
		homePlans: handler(plainReadInput, () =>
			readPlans({ items: () => readShownPlans(fetcher), now })
		)
	};
}

import { readAgents } from '$reports/lib/projects-sessions/hub-home/readAgents';
import { readChiefMessages } from '$reports/lib/projects-sessions/hub-home/readChiefMessages';
import { readOpenAsks } from '$reports/lib/projects-sessions/hub-home/readOpenAsks';
import { readPlans } from '$reports/lib/projects-sessions/hub-home/readPlans';
import { readReminders } from '$reports/lib/projects-sessions/hub-home/readReminders';
import {
	readShownItems,
	readVisibleItems
} from '$reports/lib/projects-sessions/hub-home/readShownItems';
import { readShownSources } from '$reports/lib/projects-sessions/hub-home/readShownSources';
import { readTaskDetail } from '$reports/lib/projects-sessions/hub-home/readTaskDetail';
import { readTasksBoard } from '$reports/lib/projects-sessions/hub-home/readTasksBoard';
import { RemoteFailure } from '../../../../../../remote/src/index';
import { homeReadVersion } from '../../../../../../remote/src/models/networking-security/RemoteValues';

type Input = Record<string, unknown>;

/** One thin handler: the request names the version and the fields it takes, then one operation runs. */
function handler<T extends object>(operation: (input: Input) => Promise<T>, field?: string) {
	const expected = [...(field ? [field] : []), 'version'].join();
	return async (input: Input) => {
		if (Object.keys(input).sort().join() !== expected) throw new RemoteFailure('invalid-message');
		if (input.version !== homeReadVersion) throw new RemoteFailure('unknown-method');
		return { version: homeReadVersion, ...(await operation(input)) };
	};
}

function itemIdOf({ itemId }: Input): string {
	if (typeof itemId !== 'string' || !/^[a-z0-9-]{1,200}$/i.test(itemId))
		throw new RemoteFailure('invalid-message');
	return itemId;
}

/**
 * The Home operations this Mac answers one at a time over the encrypted device connection. Each
 * reads the Tracker when asked and returns that operation's data only; nothing is stored.
 */
export function createHomeReads(fetcher: typeof fetch = fetch) {
	const now = () => Date.now();
	const shown = { items: () => readShownItems(fetcher), now };
	const visible = { items: () => readVisibleItems(fetcher), now };
	const live = { sources: () => readShownSources(fetcher), now };
	return {
		homeOpenAsks: handler(() => readOpenAsks(shown)),
		homeTasksBoard: handler(() => readTasksBoard(live)),
		homeTaskDetail: handler(async (input) => readTaskDetail(live, itemIdOf(input)), 'itemId'),
		homeChiefMessages: handler(() => readChiefMessages(shown)),
		homeReminders: handler(() => readReminders(visible)),
		homeAgents: handler(() => readAgents(live)),
		homePlans: handler(() => readPlans(shown))
	};
}

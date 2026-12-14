// @harness-uid u_q6kheadco5
import {
	buildHomeSnapshot,
	noProviders
} from '$reports/lib/projects-sessions/hub-home/homeTrackerProjection';
import { homeChatInput } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import {
	readTrackerItem,
	readTrackerSources
} from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker';
import type { TrackerSources } from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker.types';
import { RemoteFailure } from '../../../../../../remote/src/index';
import type {
	HomeAnswerOrigin,
	HomeChatInput
} from '$reports/lib/projects-sessions/hub-home/homeChat.types';
import { deliverHomeChat } from './homeTrackerChat';

/**
 * Only what the message is checked against. An answer or a reminder tap needs its own item, and a
 * Chief of Staff message needs none; reading every item for those would hold up the Tracker.
 */
async function sourcesFor(
	message: HomeChatInput,
	fetcher: typeof fetch
): Promise<TrackerSources | null> {
	const { kind, agentId, itemId } = message;
	if (kind === 'message' && agentId === 'cos') return null;
	if (kind === 'message' || kind === 'note') return readTrackerSources(fetcher, true);
	const item = await readTrackerItem(fetcher, itemId);
	return item && { items: [item], runs: [], machines: [] };
}

/**
 * What this Mac does when a device of the signed-in account answers from Home over the encrypted
 * connection: the message is checked against the Tracker as it is now, then written as Daniel's.
 */
export function createHomeChatWriter(fetcher: typeof fetch = fetch) {
	return async (input: unknown, origin: HomeAnswerOrigin = 'mac') => {
		const message = homeChatInput.safeParse(input);
		if (!message.success) throw new RemoteFailure('invalid-message');
		const sources = await sourcesFor(message.data, fetcher).catch(() => null);
		const home = buildHomeSnapshot(sources, noProviders, Date.now());
		return deliverHomeChat(message.data, home, fetcher, origin);
	};
}

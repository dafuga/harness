import { trackerPersonalAgent } from '../../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import { homeOpenAsksRead } from '$reports/lib/projects-sessions/hub-home/homeOpenAsks';
import { visibleTrackerItems } from '$reports/lib/projects-sessions/hub-home/homeTrackerProjection';
import { readTrackerItems } from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker';
import { RemoteFailure } from '../../../../../../remote/src/index';
import { homeReadVersion } from '../../../../../../remote/src/models/networking-security/RemoteValues';

/** A request names the version and nothing else; an unknown version is an unknown request. */
function checkVersion(input: Record<string, unknown>) {
	if (Object.keys(input).join() !== 'version') throw new RemoteFailure('invalid-message');
	if (input.version !== homeReadVersion) throw new RemoteFailure('unknown-method');
}

/**
 * The Home operations this Mac answers one at a time over the encrypted device connection. Each
 * reads the Tracker when asked and returns that operation's data only; nothing is stored.
 */
export function createHomeReads(fetcher: typeof fetch = fetch) {
	return {
		async homeOpenAsks(input: Record<string, unknown>) {
			checkVersion(input);
			const items = await readTrackerItems(fetcher).catch(() => null);
			if (!items) return { version: homeReadVersion, status: 'unavailable' as const };
			const shown = visibleTrackerItems({ items }).filter(
				(item) => !trackerPersonalAgent(item.agent)
			);
			return {
				version: homeReadVersion,
				status: 'ready' as const,
				...homeOpenAsksRead(shown, Date.now())
			};
		}
	};
}

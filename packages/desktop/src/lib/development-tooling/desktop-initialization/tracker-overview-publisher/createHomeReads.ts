// @harness-uid u_zzarmdgcjo
import { readOpenAsks } from '$reports/lib/projects-sessions/hub-home/readOpenAsks';
import { readShownFlagged } from '$reports/lib/projects-sessions/hub-home/readShownFlagged';
import { RemoteFailure } from '../../../../../../remote/src/index';
import { homeReadVersion } from '../../../../../../remote/src/models/networking-security/RemoteValues';

/** One thin handler: the request names the version and nothing else, then one operation runs. */
function handler<T extends object>(operation: () => Promise<T>) {
	return async (input: Record<string, unknown>) => {
		if (Object.keys(input).join() !== 'version') throw new RemoteFailure('invalid-message');
		if (input.version !== homeReadVersion) throw new RemoteFailure('unknown-method');
		return { version: homeReadVersion, ...(await operation()) };
	};
}

/**
 * The Home operations this Mac answers one at a time over the encrypted device connection. Each
 * reads the Tracker when asked and returns that operation's data only; nothing is stored.
 */
export function createHomeReads(fetcher: typeof fetch = fetch) {
	const data = { items: () => readShownFlagged(fetcher), now: () => Date.now() };
	return { homeOpenAsks: handler(() => readOpenAsks(data)) };
}

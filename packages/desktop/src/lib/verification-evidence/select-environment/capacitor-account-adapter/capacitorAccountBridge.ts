import { browserBridge } from '../../../../adapters/explorer-ui/browser-project-adapter/browserBridge';
import type { BrowserApi, Query } from '../../../../models/development-tooling/BrowserApi.types';
import type { DesktopBridge } from '../../../../models/development-tooling/DesktopBridge.types';
import type {
	AccountNativeCall,
	AccountNativeReply
} from '../../../../models/development-tooling/Environment.types';
import type { DesktopProject } from '../../../../models/projects-sessions/ProjectContext.types';
import { artifactLimit } from '../../../../utils/reports-media/artifactMedia';
import { decoded, failure, fields, json, plain, replyLimit } from './capacitorAccountCodec';
import type { OverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverview.types';

const notMade = 'This request is not made from this phone.';
export const overviewPath = '/api/tracker-overview';
/** The assembly verbs this phone's signed channel may carry; other verbs are refused before any call. */
export const hubMethods = new Set(['GET', 'POST']);
/** One plain /api path: no query, fragment, traversal or absolute URL, as in the Mac main process. */
export const hubPathPattern = /^\/api(?:\/[a-z0-9][a-z0-9_-]*)+$/;
export const unavailableOverview: OverviewSnapshot = { status: 'unavailable' };
/** The Hub's answers that deny this account the overview: not signed in, not the owner, or not found. */
const denying = [401, 403, 404];

/** Only a complete overview is shown; any other answer reads as unavailable, with no rows. */
export function readableOverview(value: unknown): OverviewSnapshot {
	const snapshot = value as { status?: unknown; projects?: unknown; machines?: unknown } | null;
	if (snapshot?.status !== 'ready' || !Array.isArray(snapshot.projects)) return unavailableOverview;
	if (!Array.isArray(snapshot.machines)) return unavailableOverview;
	return snapshot as OverviewSnapshot;
}

export function deniedBy(cause: unknown): boolean {
	const status = (cause as { status?: unknown } | null)?.status;
	return typeof status === 'number' && denying.includes(status);
}

/** A 403 of a project path clears those projects; the overview's own 403 only withdraws its offer. */
export function projectDenied(call: AccountNativeCall, status: number): boolean {
	return (
		status === 403 && (call.path === '/api/projects' || call.path.startsWith('/api/projects/'))
	);
}

/** The API of the shared reads over the plugin: the same paths, no origin and no credential. */
function browserApiOf(send: (call: AccountNativeCall) => Promise<AccountNativeReply>): BrowserApi {
	const read = (path: string, query?: Query) => send({ method: 'GET', path, query: fields(query) });
	return {
		get: async <T>(path: string, query?: Query) => json<T>(await read(path, query)),
		send: async <T>(method: 'POST' | 'DELETE', path: string, body?: unknown) => {
			if (method !== 'POST') throw failure(400, 'request-refused', notMade);
			return json<T>(await send({ method, path, body: plain(body) }));
		},
		media: async (path: string, query?: Query) => {
			const reply = await read(path, query);
			return { bytes: decoded(reply.data, artifactLimit), mediaType: String(reply.contentType) };
		},
		bytes: async (path: string, query?: Query) =>
			decoded((await read(path, query)).data, replyLimit)
	};
}

export function accountBrowserBridge(
	send: (call: AccountNativeCall) => Promise<AccountNativeReply>
): DesktopBridge {
	return {
		...browserBridge(browserApiOf(send)),
		homeAskDesign: async ({ id }) =>
			json(await send({ method: 'GET', path: '/api/hub-home/design', query: { id } }))
	};
}

export async function listAccountProjects(shared: DesktopBridge): Promise<DesktopProject[]> {
	try {
		return await shared.listProjects!();
	} catch (cause) {
		const { status, code } = (cause ?? {}) as { status?: number; code?: string };
		if (status === 401 || (status === 503 && code === 'collaboration-disabled')) return [];
		throw cause;
	}
}

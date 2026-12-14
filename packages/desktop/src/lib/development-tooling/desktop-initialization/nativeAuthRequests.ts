import { homeOutgoingPath } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft';
import type { DesignCanvasData } from '$reports/utils/planning-collaboration/designCanvas.types';
import type { OverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverview.types';
import type { HubRequestInput } from '../../../models/development-tooling/DesktopBridge.types';
import { NativeSignInError, type AuthOptions } from './NativeAuthService.types';

/** The owner-only Hub overview; only the verified native account of this device may read it. */
const overviewPath = '/api/tracker-overview';
const unavailableOverview: OverviewSnapshot = { status: 'unavailable' };
const hubMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const hubPathPattern = /^\/api(?:\/[a-z0-9][a-z0-9_-]*)+$/;

/** Only a complete overview is shown; any other answer reads as unavailable, with no rows. */
function readableOverview(value: unknown): OverviewSnapshot {
	const snapshot = value as { status?: unknown; projects?: unknown; machines?: unknown } | null;
	if (snapshot?.status !== 'ready' || !Array.isArray(snapshot.projects)) return unavailableOverview;
	if (!Array.isArray(snapshot.machines)) return unavailableOverview;
	return snapshot as OverviewSnapshot;
}

/**
 * The owner's overview, read with this device's own account: one exact GET, no query or body.
 * Signed out, refused, unreachable, malformed, or answered after the session changed reads as
 * unavailable. Nothing falls back to the local tracker, and no earlier snapshot is kept.
 */
export async function readOverview(options: AuthOptions): Promise<OverviewSnapshot> {
	const generation = options.store.generation;
	try {
		const value = await options.http.json(overviewPath);
		return options.store.generation === generation ? readableOverview(value) : unavailableOverview;
	} catch {
		return unavailableOverview;
	}
}

/** A fixed route, using only the current native account in the main process. */
export async function outgoingDrafts(
	{ http, store }: AuthOptions,
	input: Record<string, unknown>,
	isCurrent: () => boolean
): Promise<unknown> {
	const session = store.generation;
	const credential = await http.authorize();
	const sameAccount = () => isCurrent() && store.generation === session;
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	const request = Object.keys(input).length
		? { method: 'POST', body: JSON.stringify(input) }
		: undefined;
	const response = await http.request(homeOutgoingPath, credential, request);
	const result: unknown = await response.json();
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	return result;
}

/**
 * The one assembly target a window may name: an HTTP verb and a plain /api path. No query,
 * fragment, traversal or absolute URL, so a window cannot name another origin or endpoint shape.
 */
function hubTarget(input: HubRequestInput): { method: string; path: string } | undefined {
	const method = typeof input?.method === 'string' ? input.method.toUpperCase() : '';
	const path = typeof input?.path === 'string' ? input.path : '';
	return hubMethods.has(method) && path.length <= 200 && hubPathPattern.test(path)
		? { method, path }
		: undefined;
}

/**
 * One assembly request, using only the current native account in the main process. Non-GET
 * requests carry an empty JSON body; the renderer has no body channel and none is invented here.
 */
export async function hubRequest(
	{ http, store }: AuthOptions,
	input: HubRequestInput,
	isCurrent: () => boolean
): Promise<unknown> {
	const target = hubTarget(input);
	if (!target) throw new Error('Invalid Hub request.');
	const session = store.generation;
	const credential = await http.authorize();
	const sameAccount = () => isCurrent() && store.generation === session;
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	const request =
		target.method === 'GET'
			? { method: target.method }
			: { method: target.method, body: JSON.stringify({}) };
	const response = await http.request(target.path, credential, request);
	const result: unknown = await response.json();
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	return result;
}

/** One design preview, using only the current native account in the main process. */
export async function askDesign(
	{ http, store }: AuthOptions,
	id: string,
	isCurrent: () => boolean
): Promise<DesignCanvasData | null> {
	if (!/^[a-f0-9]{64}$/.test(id)) return null;
	const session = store.generation;
	const value = await http.json(`/api/hub-home/design?id=${id}`);
	return isCurrent() && store.generation === session ? (value as DesignCanvasData) : null;
}

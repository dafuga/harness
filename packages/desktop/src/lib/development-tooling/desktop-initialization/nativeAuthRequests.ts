import { homeOutgoingPath } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft';
import type { AuthOptions } from './NativeAuthService.types';
import { NativeSignInError } from './NativeAuthService.types';
import type { NativeHostedStatus } from '../../../models/projects-sessions/ProjectContext.types';
import {
	prototypeImportCall,
	replyLimit
} from '../../verification-evidence/select-environment/capacitor-account-adapter/capacitorAccountCodec';
import type { NativePrototypeRequest } from '../../../models/development-tooling/DesktopBridge.types';
import type { OverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverview.types';

/** The owner-only Hub overview; only the verified native account of this device may read it. */
const overviewPath = '/api/tracker-overview';
const unavailableOverview: OverviewSnapshot = { status: 'unavailable' };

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
async function accountJson(
	{ http, store }: AuthOptions,
	path: string,
	request: RequestInit | undefined,
	isCurrent: () => boolean
): Promise<unknown> {
	const session = store.generation;
	const credential = await http.authorize();
	const sameAccount = () => isCurrent() && store.generation === session;
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	const response = await http.request(path, credential, request);
	const text = await response.text();
	if (new TextEncoder().encode(text).byteLength > replyLimit)
		throw new NativeSignInError('The Harness Hub answer exceeded the size limit.');
	let result: unknown;
	try {
		result = JSON.parse(text);
	} catch {
		throw new NativeSignInError('The Harness Hub sent an unreadable answer.');
	}
	if (!sameAccount()) throw new NativeSignInError('The Harness account changed.');
	return result;
}

export async function readPrototype(
	options: AuthOptions,
	input: Parameters<NativePrototypeRequest>[0],
	isCurrent: () => boolean
): Promise<unknown> {
	const call = prototypeImportCall(input);
	const query = call.query ? `?${new URLSearchParams(call.query)}` : '';
	const request =
		call.method === 'POST' ? { method: 'POST', body: JSON.stringify(call.body) } : undefined;
	return accountJson(options, `${call.path}${query}`, request, isCurrent);
}

export function readOutgoing(
	options: AuthOptions,
	input: Record<string, unknown>,
	isCurrent: () => boolean
): Promise<unknown> {
	const request = Object.keys(input).length
		? { method: 'POST', body: JSON.stringify(input) }
		: undefined;
	return accountJson(options, homeOutgoingPath, request, isCurrent);
}

export async function logoutSession(options: AuthOptions): Promise<NativeHostedStatus> {
	const credential = await options.store.read();
	try {
		if (credential?.origin === options.origin)
			await options.http.request('/api/auth/logout', credential, { method: 'POST', body: '{}' });
	} finally {
		await options.store.clear();
		await options.clearCache?.();
	}
	return { configured: true, state: 'signed-out' };
}

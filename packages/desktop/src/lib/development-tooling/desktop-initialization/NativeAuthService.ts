// @harness-uid u_bt6e76o6y5
import { homeOutgoingPath } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft';
import type { Pending, AuthOptions } from './NativeAuthService.types';
import { NativeSignInError } from './NativeAuthService.types';
import { NativeSignInService } from '../../../services/accounts-access/NativeSignInService';
import type { DesignCanvasData } from '$reports/utils/planning-collaboration/designCanvas.types';
import type { NativeHostedStatus } from '../../../models/projects-sessions/ProjectContext.types';
import { NativeAccountStatusService } from './NativeAccountStatusService';
import { responseRecord } from '../../../validators/projects-sessions/RemoteProjectResponseValidator';
import type { OverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverview.types';
import type { HubRequestInput } from '../../../models/development-tooling/DesktopBridge.types';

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
async function readOverview(options: AuthOptions): Promise<OverviewSnapshot> {
	const generation = options.store.generation;
	try {
		const value = await options.http.json(overviewPath);
		return options.store.generation === generation ? readableOverview(value) : unavailableOverview;
	} catch {
		return unavailableOverview;
	}
}

/** A fixed route, using only the current native account in the main process. */
async function outgoingDrafts(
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

const hubMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const hubPathPattern = /^\/api(?:\/[a-z0-9][a-z0-9_-]*)+$/;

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
async function hubRequest(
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
async function askDesign(
	{ http, store }: AuthOptions,
	id: string,
	isCurrent: () => boolean
): Promise<DesignCanvasData | null> {
	if (!/^[a-f0-9]{64}$/.test(id)) return null;
	const session = store.generation;
	const value = await http.json(`/api/hub-home/design?id=${id}`);
	return isCurrent() && store.generation === session ? (value as DesignCanvasData) : null;
}

export class NativeAuthService {
	private pending: Pending | null = null;
	private signedIn = false;
	private queue: Promise<unknown> = Promise.resolve();
	private readonly signIn: NativeSignInService;
	private generation = 0;
	constructor(private options: AuthOptions) {
		this.signIn = new NativeSignInService(options);
	}
	get admitted(): boolean {
		return this.signedIn;
	}

	connect(google = false): Promise<NativeHostedStatus> {
		return this.serial(() => this.begin(google));
	}
	status(): Promise<NativeHostedStatus> {
		return this.serial(() => this.refresh());
	}
	disconnect(): Promise<NativeHostedStatus> {
		this.generation++;
		this.signedIn = false;
		return this.serial(async () => {
			this.options.onDisconnect?.();
			this.clearPending();
			const credential = await this.options.store.read();
			try {
				if (credential?.origin === this.options.origin)
					await this.options.http.request('/api/auth/logout', credential, {
						method: 'POST',
						body: '{}'
					});
			} finally {
				await this.options.store.clear();
				await this.options.clearCache?.();
			}
			return { configured: true, state: 'signed-out' };
		});
	}
	overview(): Promise<OverviewSnapshot> {
		return readOverview(this.options);
	}

	homeAskDesign(id: string): Promise<DesignCanvasData | null> {
		const generation = this.generation;
		return askDesign(this.options, id, () => this.generation === generation);
	}

	outgoingDrafts(input: Record<string, unknown>): Promise<unknown> {
		const generation = this.generation;
		return outgoingDrafts(this.options, input, () => this.generation === generation);
	}

	hubRequest(input: HubRequestInput): Promise<unknown> {
		const generation = this.generation;
		return hubRequest(this.options, input, () => this.generation === generation);
	}

	private serial(action: () => Promise<NativeHostedStatus>): Promise<NativeHostedStatus> {
		const generation = this.generation;
		const next = this.queue.then(action).then((status) => {
			if (generation === this.generation) {
				this.signedIn = status.state === 'signed-in';
				if (this.signedIn && status.actor) this.options.onSignIn?.(status.actor.id);
			}
			return status;
		});
		this.queue = next.catch(() => undefined);
		return next;
	}
	private async begin(google: boolean): Promise<NativeHostedStatus> {
		if (this.pending) return this.pending.status;
		if (this.signedIn) return this.refresh();
		const fresh = await this.signIn.prepare(google);
		this.pending = fresh;
		return fresh.status;
	}

	private clearPending() {
		this.pending?.callback?.close();
		this.pending = null;
	}

	private async refresh(): Promise<NativeHostedStatus> {
		if (this.pending) return this.poll(this.pending);
		const credential = await this.options.store.read();
		if (!credential) {
			const status = responseRecord(await this.options.http.publicStatus());
			return { configured: status.configured === true, state: 'signed-out' };
		}
		return new NativeAccountStatusService(this.options).read(credential);
	}
	private async poll(pending: Pending): Promise<NativeHostedStatus> {
		if (Date.parse(pending.status.handoff!.expiresAt) <= this.now()) {
			this.clearPending();
			return { configured: true, state: 'signed-out' };
		}
		if (pending.next > this.now()) return pending.status;
		pending.next = this.now() + pending.status.handoff!.interval * 1000;
		if (pending.callback) {
			const code = pending.callback.take();
			if (!code) return pending.status;
			this.pending = null;
			return this.signIn.exchange(pending, code);
		}
		const result = responseRecord(
			await this.options.http.publicJson('/api/auth/native/poll', { handoffId: pending.handoffId })
		);
		if (result.status === 'pending') return pending.status;
		this.pending = null;
		if (result.status !== 'approved')
			throw new NativeSignInError('Native handoff expired or was refused.');
		return this.signIn.exchange(pending);
	}

	private now(): number {
		return this.options.now?.() ?? Date.now();
	}
}

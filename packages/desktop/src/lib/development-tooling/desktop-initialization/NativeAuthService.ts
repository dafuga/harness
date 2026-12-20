// @harness-uid u_bt6e76o6y5
import { homeOutgoingPath } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft';
import type { Pending, AuthOptions } from './NativeAuthService.types';
import { NativeSignInError } from './NativeAuthService.types';
import { NativeSignInService } from '../../../services/accounts-access/NativeSignInService';
import type { DesignCanvasData } from '$reports/utils/planning-collaboration/designCanvas.types';
import type { NativeHostedStatus } from '../../../models/projects-sessions/ProjectContext.types';
import { NativeAccountStatusService } from './NativeAccountStatusService';
import {
	prototypeImportCall,
	replyLimit
} from '../../verification-evidence/select-environment/capacitor-account-adapter/capacitorAccountCodec';
import { readProjectPreview } from './readProjectPreview';
import { previewHostFromOrigin } from '../../verification-evidence/select-environment/capacitor-account-adapter/projectPreviewValidation';
import type {
	NativeProjectPreviewRequest,
	NativePrototypeRequest
} from '../../../models/development-tooling/DesktopBridge.types';
import { responseRecord } from '../../../validators/projects-sessions/RemoteProjectResponseValidator';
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

async function readPrototype(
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
function readOutgoing(
	options: AuthOptions,
	input: Record<string, unknown>,
	isCurrent: () => boolean
): Promise<unknown> {
	const request = Object.keys(input).length
		? { method: 'POST', body: JSON.stringify(input) }
		: undefined;
	return accountJson(options, homeOutgoingPath, request, isCurrent);
}

async function logoutSession(options: AuthOptions): Promise<NativeHostedStatus> {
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
	get projectPreviewHost(): string | undefined {
		return this.signedIn ? previewHostFromOrigin(this.options.origin) : undefined;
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
		return this.serial(() => {
			this.options.onDisconnect?.();
			this.clearPending();
			return logoutSession(this.options);
		});
	}
	overview(): Promise<OverviewSnapshot> {
		return readOverview(this.options);
	}
	async homeAskDesign(id: string): Promise<DesignCanvasData | null> {
		if (!/^[a-f0-9]{64}$/.test(id)) return null;
		const generation = this.generation;
		const { http, store } = this.options;
		const session = store.generation;
		const value = await http.json(`/api/hub-home/design?id=${id}`);
		return this.generation === generation && store.generation === session
			? (value as DesignCanvasData)
			: null;
	}
	outgoingDrafts(input: Record<string, unknown>): Promise<unknown> {
		const generation = this.generation;
		return readOutgoing(this.options, input, () => this.generation === generation);
	}
	prototypeRequest(input: Parameters<NativePrototypeRequest>[0]): Promise<unknown> {
		const generation = this.generation;
		return readPrototype(this.options, input, () => this.generation === generation);
	}
	projectPreviewRequest(input: Parameters<NativeProjectPreviewRequest>[0]) {
		const generation = this.generation;
		return readProjectPreview(this.options, input, () => this.generation === generation);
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

// @harness-uid u_bt6e76o6y5
import type { Pending, AuthOptions } from './NativeAuthService.types';
import { NativeSignInError } from './NativeAuthService.types';
import { NativeSignInService } from '../../../services/accounts-access/NativeSignInService';
import type { DesignCanvasData } from '$reports/utils/planning-collaboration/designCanvas.types';
import type { NativeHostedStatus } from '../../../models/projects-sessions/ProjectContext.types';
import { NativeAccountStatusService } from './NativeAccountStatusService';
import { readProjectPreview } from './readProjectPreview';
import { previewHostFromOrigin } from '../../verification-evidence/select-environment/capacitor-account-adapter/projectPreviewValidation';
import type {
	NativeProjectPreviewRequest,
	NativePrototypeRequest
} from '../../../models/development-tooling/DesktopBridge.types';
import { responseRecord } from '../../../validators/projects-sessions/RemoteProjectResponseValidator';
import type { OverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverview.types';
import { logoutSession, readOutgoing, readOverview, readPrototype } from './nativeAuthRequests';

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

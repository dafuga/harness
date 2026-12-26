// @harness-uid u_djg3cju4tr
import type { CapacitorAccountAdapterConfig } from './CapacitorAccountAdapter.types';
import type { DesktopBridge } from '../../../../models/development-tooling/DesktopBridge.types';
import type {
	AccountNativeCall,
	AccountNativeReply,
	AccountNativeStatus
} from '../../../../models/development-tooling/Environment.types';
import type {
	CacheStatus,
	DesktopProject,
	NativeHostedStatus
} from '../../../../models/projects-sessions/ProjectContext.types';
import { everyProject } from '../../../../utils/projects-sessions/cache-status/cacheStatus';
import {
	accountIdentity,
	principal,
	failure,
	json,
	publicStatus,
	refusal,
	refused
} from './capacitorAccountCodec';
import {
	accountBrowserBridge,
	deniedBy,
	listAccountProjects,
	projectDenied,
	readableOverview,
	unavailableOverview
} from './capacitorAccountBridge';
import { parsePreviewNativeReply } from './projectPreviewCall';
import { readPreviewHost } from './projectPreviewValidation';
import type { OverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverview.types';
import { homeOutgoingPath } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft';
import type { HomeOutgoingSource } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
const changed = 'The account on this phone changed. Reload and try again.';
const isHttpOk = (status: number) => status >= 200 && status < 300;
const statusPreviewHost = (raw: unknown, state: NativeHostedStatus['state']) =>
	state === 'signed-in'
		? readPreviewHost((raw as { projectPreviewHost?: unknown } | null)?.projectPreviewHost)
		: undefined;
const defineAccountProps = (
	bridge: DesktopBridge,
	overview: () => (() => Promise<OverviewSnapshot>) | undefined,
	host: () => string | undefined
) =>
	Object.defineProperties(bridge, {
		projectOverview: { enumerable: true, get: overview },
		projectPreviewHost: { enumerable: true, get: host }
	});
/** This phone's Hub account bridge. Credentials stay in the native plugin; calls go to the Hub API. */
export class CapacitorAccountAdapter {
	private generation = 0;
	private known: NativeHostedStatus | null = null;
	private listeners = new Set<(event: CacheStatus) => void>();
	private refusedAt: number | null = null;
	private previewHost: string | undefined;
	constructor(private readonly config: CapacitorAccountAdapterConfig) {}
	/** Owner review uses the phone’s Hub account, independently of its paired computer. */
	readonly outgoing: HomeOutgoingSource = {
		read: async () => json(await this.send({ method: 'GET', path: homeOutgoingPath })),
		write: async (body) => json(await this.send({ method: 'POST', path: homeOutgoingPath, body }))
	};
	connect(): DesktopBridge {
		const shared = accountBrowserBridge(
			(call) => this.send(call),
			async (call) => parsePreviewNativeReply(await this.send(call, true))
		);
		const bridge: DesktopBridge = {
			...shared,
			onCacheStatus: (listener) => {
				this.listeners.add(listener);
				return () => this.listeners.delete(listener);
			},
			listProjects: () => this.listProjects(shared),
			hostedStatus: () => this.account(() => this.config.plugin.status()),
			connectHosted: (input) => this.account(() => this.config.plugin.connect(input)),
			disconnectHosted: () => this.disconnect()
		};
		return defineAccountProps(
			bridge,
			() =>
				this.known?.state === 'signed-in' && this.refusedAt !== this.generation
					? () => this.overview()
					: undefined,
			() => this.previewHost
		);
	}

	/** One fixed owner overview GET; refusals or switched accounts yield unavailable. */
	private async overview(): Promise<OverviewSnapshot> {
		const asked = this.generation;
		try {
			return readableOverview(
				json<unknown>(await this.send({ method: 'GET', path: '/api/tracker-overview' }))
			);
		} catch (cause) {
			if (asked === this.generation && deniedBy(cause)) this.refusedAt = asked;
			return unavailableOverview;
		}
	}

	private async listProjects(shared: DesktopBridge): Promise<DesktopProject[]> {
		const known = this.known ?? (await this.account(() => this.config.plugin.status()));
		if (known.state !== 'signed-in') return [];
		const asked = this.generation;
		const listed = await listAccountProjects(shared);
		return asked === this.generation ? listed : [];
	}
	private async account(ask: () => Promise<AccountNativeStatus>): Promise<NativeHostedStatus> {
		const asked = this.generation;
		let status: NativeHostedStatus;
		let raw: AccountNativeStatus;
		try {
			raw = await ask();
			status = publicStatus(raw);
		} catch (cause) {
			if (asked !== this.generation) return this.known!;
			const error = refusal(cause);
			if (error.status !== 401) throw error;
			this.ended();
			return this.known!;
		}
		if (asked !== this.generation) return this.known ?? status;
		const known = this.known;
		const before = principal(known);
		if (accountIdentity(status) !== accountIdentity(known)) this.generation++;
		this.known = status;
		this.previewHost = statusPreviewHost(raw, status.state);
		if (before !== null && before !== principal(status)) this.denied();
		return status;
	}

	private disconnect(): Promise<NativeHostedStatus> {
		this.ended();
		return this.account(() => this.config.plugin.disconnect());
	}

	private ended(): void {
		this.generation++;
		this.previewHost = undefined;
		this.known = { configured: this.known?.configured ?? true, state: 'signed-out' };
		this.denied();
	}
	private denied(projectId = everyProject): void {
		this.listeners.forEach((listener) => listener({ projectId, status: 'denied' }));
	}
	private async send(call: AccountNativeCall, raw = false): Promise<AccountNativeReply> {
		const asked = this.generation;
		let reply: AccountNativeReply;
		try {
			reply = await this.config.plugin.request(call);
		} catch (cause) {
			const error = refusal(cause);
			if (asked === this.generation && error.status === 401) this.ended();
			throw error;
		}
		if (asked !== this.generation) throw failure(401, 'superseded', changed);
		if (reply.status === 401) this.ended();
		if (raw) return reply;
		return this.checkedReply(call, reply);
	}
	private checkedReply(call: AccountNativeCall, reply: AccountNativeReply): AccountNativeReply {
		if (projectDenied(call, reply.status))
			this.denied(/^\/api\/projects\/([^/]+)/.exec(call.path)?.[1]);
		if (isHttpOk(reply.status)) return reply;
		throw refused(reply);
	}
}

export type { CapacitorAccountAdapterConfig } from './CapacitorAccountAdapter.types';

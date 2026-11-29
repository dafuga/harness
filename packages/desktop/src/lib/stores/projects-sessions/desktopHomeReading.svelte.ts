// @harness-uid u_44723nijtl
import type {
	HomeChatInput,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { resolveHomeDecision } from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
import { coalesced } from '$reports/lib/projects-sessions/realtime/coalesced';
import {
	homeSnapshotCache,
	homeSnapshotFreshness
} from '$reports/utils/projects-sessions/homeSnapshotCache';
import type { NativeHomeReader } from './nativeHome.svelte.types';

/** The renderer's Home reading in the Electron profile of the current Hub account. */
class DesktopHomeReading {
	home = $state.raw<OwnerHomeSnapshot | null>(null);
	settled = $state(false);
	now = $state(Date.now());
	private savedAt = $state<number | null>(null);
	private updating = $state(false);
	private fresh = $state(false);
	private account: string | undefined;
	private active = false;

	constructor(
		private readonly actor: () => string | undefined,
		private readonly reader: () => NativeHomeReader
	) {}

	private current() {
		return this.active && this.account === this.actor();
	}

	private readonly refresh = coalesced(async () => {
		const snapshot = await this.reader()
			.read()
			.catch(() => null);
		if (!this.current()) return;
		this.now = Date.now();
		this.settled = true;
		this.fresh = snapshot?.overview.status === 'ready' && !snapshot.incomplete;
		if (snapshot?.overview.status === 'ready' && !snapshot.incomplete) {
			this.home = snapshot;
			this.savedAt = this.now;
			const account = this.account;
			if (account) homeSnapshotCache.save({ account, at: this.now, snapshot, controlled: [] });
		} else if (this.savedAt === null) this.home = snapshot ?? null;
	});

	readonly read = async () => {
		if (!this.current()) return;
		this.updating = true;
		await this.refresh();
		if (this.current()) this.updating = false;
	};

	async send(input: HomeChatInput): Promise<HomeChatReceipt> {
		const refused = { id: input.id, status: 'refused' } as const;
		if (!this.current()) return refused;
		const resolved =
			this.savedAt !== null && (input.kind === 'answer' || input.armed)
				? await this.freshDecision(input)
				: input;
		return (resolved && (await this.reader().send?.(resolved))) || refused;
	}

	private async freshDecision(input: HomeChatInput) {
		if (!this.fresh || this.updating) await this.read();
		return this.current() && this.fresh ? resolveHomeDecision(this.home, input) : null;
	}

	get freshness() {
		return homeSnapshotFreshness(
			this.fresh ? null : this.savedAt,
			Boolean(this.home && this.updating)
		);
	}

	start() {
		this.active = true;
		this.account = this.actor();
		const cached = this.account ? homeSnapshotCache.read(this.account) : null;
		if (!cached) return;
		this.home = cached.snapshot;
		this.savedAt = cached.at;
		this.settled = true;
	}

	stop() {
		this.active = false;
	}
}

export function createDesktopHomeReadingStore(
	actor: () => string | undefined,
	reader: () => NativeHomeReader
) {
	return new DesktopHomeReading(actor, reader);
}

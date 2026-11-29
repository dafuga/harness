// @harness-uid u_44723nijtl
import type {
	HomeChatInput,
	HomeChatReceipt,
	OwnerHomeSnapshot
} from '../../../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { homeShowsDecision } from '../../../../../reports/src/lib/projects-sessions/hub-home/homeDirectAgents';
import { coalesced } from '../../../../../reports/src/lib/projects-sessions/realtime/coalesced';
import {
	homeSnapshotCache,
	homeSnapshotFreshness
} from '../../../../../reports/src/utils/projects-sessions/homeSnapshotCache';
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
		else if (this.home?.cosTranscript) this.home = { ...this.home, cosTranscript: undefined };
	});

	readonly read = async () => {
		if (!this.current()) return;
		this.updating = true;
		await this.refresh();
		if (this.current()) this.updating = false;
	};

	private needsLiveDecision(input: HomeChatInput) {
		return (
			(!this.fresh || this.updating) &&
			this.savedAt !== null &&
			(input.kind === 'answer' || input.armed)
		);
	}

	async send(input: HomeChatInput): Promise<HomeChatReceipt> {
		const refused = { id: input.id, status: 'refused' } as const;
		if (!this.current()) return refused;
		if (this.needsLiveDecision(input)) {
			await this.read();
			if (!this.current() || !this.fresh || !homeShowsDecision(this.home, input)) return refused;
		}
		return (await this.reader().send?.(input)) ?? refused;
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

// @harness-uid u_44fp37kio3
import type {
	HomeChatReceipt,
	OwnerHomeSnapshot,
	SendHomeChat
} from '../../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type { ReadHomeResult } from '../../../../reports/src/components/projects-sessions/hub-home/hubHomeView.types';
import type { listedHomeSnapshot } from '../../../../reports/src/lib/projects-sessions/hub-home/homeDirectAgents';
import type { RealtimeState } from '../../../../reports/src/lib/projects-sessions/realtime/realtime.types';
import type { LinkedHome } from '../../services/networking-security/LinkedHomeService';
import type { HomeSnapshotCache } from '../../../../reports/src/utils/projects-sessions/homeSnapshotCache.types';
import type { HubHomeReads } from './hubHomeReads.types';

/** The one Home reading of a signed-in page, shared by Home and the agents dock. */
export interface HubHomeSource {
	/** The Hub's stored Home; null until it has answered. */
	readonly home: ReadHomeResult | null;
	/** The linked computers' own answer; null until the first one arrives. */
	readonly live: LinkedHome | null;
	/** The newest of both, listed as Home shows it. */
	readonly snapshot: ReturnType<typeof listedHomeSnapshot> | null;
	readonly cosTranscript: OwnerHomeSnapshot['cosTranscript'];
	readonly controlled: string[];
	readonly link: RealtimeState | null;
	readonly now: number;
	readonly freshness: string;
	send: SendHomeChat;
	receipt: (id: string) => Promise<HomeChatReceipt>;
	readDocument: HubHomeReads['readDocument'];
	/** Reads the Home and the linked computers again. */
	refresh: () => void;
	refreshChat: () => Promise<void>;
	/** Reads the Home again without asking pages to read their own data. */
	reread: () => void;
	setControlled: (controlled: string[]) => void;
	/** Hears every full refresh, including one already begun, so a page reads on the same beat. */
	onRefresh: (listener: () => void) => () => void;
}

/** What the shared source has read, as the page sees it. */
export interface Readings {
	account: string | null;
	cached: HomeSnapshotCache | null;
	fallback: OwnerHomeSnapshot | null;
	cosTranscript?: OwnerHomeSnapshot['cosTranscript'];
	fresh: boolean;
	updating: boolean;
	home: ReadHomeResult | null;
	live: LinkedHome | null;
	link: RealtimeState | null;
	now: number;
}

/** What a signed-in session holds while it reads: its own readers and its last full read. */
export interface Reading {
	reads: HubHomeReads | null;
	readTurn: number;
	readAllAt: number;
	listeners: Set<() => void>;
}

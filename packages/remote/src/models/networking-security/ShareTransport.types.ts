// @harness-uid u_4jc3kgmz6c
import type { SealedChainEntry } from './Sealed.types';
import type {
	ShareChainEntry,
	ShareGrant,
	ShareMemberRole,
	ShareResourceKind,
	ShareRole
} from './Share.types';

/** Runtime context inspected by resolveShareMockMode to fail closed in production. */
export interface ShareMockContext {
	host?: string | null;
	isProductionBuild?: boolean;
	isTestRuntime?: boolean;
}

/** Resolved mock-mode state with visible UI badge and log prefix when enabled. */
export type ShareMockMode =
	| { enabled: false; badge: null; logPrefix: '' }
	| { enabled: true; badge: 'MOCK'; logPrefix: '[MOCK]' };

/** Directory lookup response (minimal fields only; never includes sealed_chain or devices). */
export interface ShareDirectoryLookup {
	found: boolean;
	actorId?: string;
	displayName?: string;
}

/** Summary metadata returned by GET /api/share/v1/resources. */
export interface ShareResourceSummary {
	resource: string;
	kind: ShareResourceKind;
	role: ShareRole;
	epoch: number;
	updatedAt: number;
}

/** Pending incoming invite returned by GET /api/share/v1/invites. */
export interface SharePendingInvite {
	inviteId: string;
	resource: string;
	kind: ShareResourceKind;
	inviterAccount: string;
	inviterEmail: string;
	role: ShareMemberRole;
	status: 'pending' | 'accepted_awaiting_keys';
	createdAt: number;
}

/** Stored op log row returned by GET /api/share/v1/resources/:id/ops. */
export interface ShareStoredOp {
	seq: number;
	opId: string;
	device: string;
	receivedAt: number;
	envelope: string;
}

/** Changed object summary returned by GET /api/share/v1/resources/:id/objects?after=N. */
export interface ShareObjectSummary {
	id: string;
	revision: number;
	size: number;
	change: number;
}

/** Transport port implemented by both ShareHttpTransport (real Hub) and ShareMockHub (mock mode). */
export interface ShareTransportPort {
	registerDirectory(): Promise<{ actorId: string; email: string; displayName: string }>;
	/** A hit lets a resource owner read that actor's sealed_chain for 10 minutes, to invite them. */
	lookupDirectory(email: string): Promise<ShareDirectoryLookup>;
	/** Co-members, invite counterparties, recent lookups and any ever-accepted member's chain. */
	getPeerChain(
		actorId: string,
		after?: number
	): Promise<{ entries: SealedChainEntry[]; head: string; more: boolean }>;
	createResource(input: {
		resource: string;
		kind: ShareResourceKind;
		genesis: ShareChainEntry;
		grants: ShareGrant[];
	}): Promise<{ resource: string; seq: number; hash: string }>;
	listResources(options?: {
		kind?: ShareResourceKind;
		cursor?: string;
		limit?: number;
	}): Promise<{ resources: ShareResourceSummary[]; nextCursor: string | null }>;
	getChain(
		resource: string,
		after?: number
	): Promise<{ entries: ShareChainEntry[]; head: string; more: boolean }>;
	/** `bind` (with its new epoch's `grants`) or `rotate`; stored atomically. */
	appendChain(
		resource: string,
		entry: ShareChainEntry,
		grants?: ShareGrant[]
	): Promise<{ seq: number; hash: string }>;
	/**
	 * Pre-bound (`account` set): `entry` carries `nextCommitment` and `grants` holds the new epoch for
	 * accepted members and this invitee, stored atomically. Unbound: neither is present.
	 */
	createInvite(
		resource: string,
		input: {
			inviteId: string;
			email: string;
			account: string | null;
			role: ShareMemberRole;
			entry: ShareChainEntry;
			grants?: ShareGrant[];
		}
	): Promise<{ inviteId: string; seq: number; hash: string }>;
	cancelInvite(
		resource: string,
		inviteId: string,
		input: {
			entry: ShareChainEntry;
			grants?: ShareGrant[];
		}
	): Promise<{ seq: number; hash: string }>;
	listInvites(): Promise<{ invites: SharePendingInvite[] }>;
	acceptInvite(
		inviteId: string,
		entry?: ShareChainEntry
	): Promise<{ status: 'accepted' | 'accepted_awaiting_keys' }>;
	declineInvite(inviteId: string, entry?: ShareChainEntry): Promise<{ status: 'declined' }>;
	updateMemberRole(
		resource: string,
		account: string,
		input: {
			role: ShareMemberRole;
			entry: ShareChainEntry;
			grants?: ShareGrant[];
		}
	): Promise<{ seq: number; hash: string }>;
	revokeMember(
		resource: string,
		account: string,
		input: {
			entry: ShareChainEntry;
			grants: ShareGrant[];
		}
	): Promise<{ seq: number; hash: string }>;
	leaveResource(resource: string, entry: ShareChainEntry): Promise<{ seq: number; hash: string }>;
	/** Self-device enrollment only: the caller's own devices, current epoch. */
	putGrants(resource: string, grants: ShareGrant[]): Promise<{ stored: number }>;
	getGrants(resource: string, device: string): Promise<{ grants: ShareGrant[] }>;
	postOps(
		resource: string,
		envelopes: string[]
	): Promise<{ ops: { opId: string; seq: number }[]; head: number }>;
	getOps(
		resource: string,
		after?: number,
		limit?: number
	): Promise<{ ops: ShareStoredOp[]; next: number; more: boolean }>;
	putObject(
		resource: string,
		objectId: string,
		envelope: string
	): Promise<{ revision: number; change: number }>;
	getObject(
		resource: string,
		objectId: string
	): Promise<{ envelope: string; revision: number } | null>;
	listObjects(
		resource: string,
		after?: number
	): Promise<{ objects: ShareObjectSummary[]; next: number; more: boolean }>;
}

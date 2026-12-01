// @harness-uid u_qxwkwkrsah
import type { SealedChainPin, SealedChainState, SealedJsonValue } from './Sealed.types';

/** Domain category of a cross-user shared resource. */
export type ShareResourceKind = 'list' | 'calendar' | 'calendar-event' | 'agent-channel';

/** Authorization role held by a member on a shared resource. */
export type ShareRole = 'owner' | 'editor' | 'viewer';

/** Non-owner roles assignable when inviting or updating a member. */
export type ShareMemberRole = Exclude<ShareRole, 'owner'>;

/** Lifecycle state of a member in a shared resource. */
export type ShareMemberStatus =
	| 'pending'
	| 'accepted'
	| 'declined'
	| 'cancelled'
	| 'revoked'
	| 'left';

/** Actions checked against the shared-resource permissions matrix. */
export type ShareAction =
	| 'read-chain'
	| 'read-data'
	| 'write-data'
	| 'wrap-self-grant'
	| 'wrap-other-grant'
	| 'invite'
	| 'bind'
	| 'cancel-invite'
	| 'change-role'
	| 'revoke'
	| 'rotate'
	| 'leave';

/** Machine-readable error codes thrown by ShareError. */
export type ShareErrorCode =
	| 'INVALID_INPUT'
	| 'UNAUTHORIZED'
	| 'FORBIDDEN'
	| 'INVALID_SIGNATURE'
	| 'NON_CANONICAL_SIGNATURE'
	| 'CHAIN_INVALID'
	| 'CHAIN_ROLLBACK'
	| 'CHAIN_FORK'
	| 'CHAIN_STALE'
	| 'PEER_PIN_MISMATCH'
	| 'PEER_CHAIN_UNAVAILABLE'
	| 'GRANT_INVALID'
	| 'COMMITMENT_MISMATCH'
	| 'ENVELOPE_INVALID'
	| 'EPOCH_MISMATCH'
	| 'EPOCH_REGRESSION'
	| 'OBJECT_MISMATCH'
	| 'REVISION_MISMATCH'
	| 'UNSUPPORTED_VERSION'
	| 'MOCK_IN_PRODUCTION'
	| 'TRANSPORT_ERROR'
	| 'CONFLICT'
	| 'RATE_LIMITED'
	| 'NOT_FOUND';

/** Integer-only share_chain bodies. `nextCommitment` mints epoch+1; invite has it iff account is set. */
export type ShareChainBody =
	| { type: 'create'; kind: ShareResourceKind; commitment: string }
	| {
			type: 'invite';
			inviteId: string;
			email: string;
			account: string | null;
			role: ShareMemberRole;
			nextCommitment?: string;
	  }
	| { type: 'bind'; inviteId: string; account: string; nextCommitment: string }
	| { type: 'accept'; inviteId: string }
	| { type: 'decline'; inviteId: string }
	| { type: 'cancel'; inviteId: string; nextCommitment?: string }
	| { type: 'role'; account: string; role: ShareMemberRole; nextCommitment?: string }
	| { type: 'revoke'; account: string; nextCommitment?: string }
	| { type: 'leave' }
	| { type: 'rotate'; epoch: number; commitment: string };

/** Unsigned append-only entry of a shared resource's membership and epoch chain. */
export interface UnsignedShareChainEntry {
	resource: string;
	seq: number;
	prev: string;
	at: number;
	byAccount: string;
	byDevice: string;
	body: ShareChainBody;
}

/** Signed append-only entry of a shared resource's membership and epoch chain. */
export interface ShareChainEntry extends UnsignedShareChainEntry {
	sig: string; // base64url canonical low-S raw r||s ECDSA P-256 SHA-256 (64 bytes)
}

/** Local client pin preventing share_chain rollback or silent server forks. */
export interface ShareChainPin {
	seq: number;
	head: string;
}

/** Projected member state inside a verified ShareChainState. */
export interface ShareChainMember {
	account: string;
	email: string | null;
	role: ShareRole;
	status: ShareMemberStatus;
	joinedAtEpoch: number | null; // first epoch minted for this period; null after a late accept
	revokedAtEpoch: number | null;
	lastRemovedSeq: number | null; // seq of the latest revoke or leave; kept on re-admission
}

/** Projected invite state inside a verified ShareChainState. */
export interface ShareChainInvite {
	inviteId: string;
	email: string;
	account: string | null;
	role: ShareMemberRole;
	status: 'pending' | 'accepted' | 'declined' | 'cancelled';
	grantEpoch: number | null; // epoch a pre-bound invite minted for its invitee; null if unbound
	createdAtSeq: number; // seq of its invite entry; dead once older than a member's lastRemovedSeq
}

/** Verified state projected from a resource's share_chain. */
export interface ShareChainState {
	resource: string;
	kind: ShareResourceKind;
	ownerAccount: string;
	seq: number;
	head: string;
	epoch: number;
	commitments: Record<number, string>; // base64url shareCommitment per epoch
	/** Role per epoch, only for accounts in that membership period (historical and live checks). */
	roleByEpoch: Record<number, Record<string, ShareRole>>;
	members: Record<string, ShareChainMember>;
	invites: Record<string, ShareChainInvite>;
	/** True after leave, decline, late accept, non-atomic removal or a revoked device; rotate first. */
	stale: boolean;
}

/** Inputs to verify a resource's share_chain against peer sealed_chains and an optional local pin. */
export interface VerifyShareChainOptions {
	resource: string;
	peerChains: Record<string, SealedChainState>;
	pin?: ShareChainPin | null;
	/** Optional device IDs known to hold current-epoch grants; triggers stale if any is revoked. */
	grantedDevices?: Record<string, string[]>;
}

/** Cross-user HPKE resource key grant wrapped for one verified admin device. */
export interface ShareGrant {
	resource: string;
	epoch: number;
	recipientAccount: string;
	recipientDevice: string;
	enc: string; // base64url HPKE encapsulated key (65 bytes)
	ct: string; // base64url HPKE ciphertext of dataKey(32) || indexKey(32)
}

/** Parsed JSON payload inside the detached-signature body of a ShareEnvelope. */
export interface ShareEnvelopeBody<
	TPayload extends Record<string, SealedJsonValue> = Record<string, SealedJsonValue>
> {
	v: number;
	minReaderVersion: number;
	senderHarnessVersion: string;
	resource: string;
	epoch: number;
	objectId: string;
	revision: number;
	channelKind: ShareResourceKind;
	type: string;
	id: string;
	senderAccount: string;
	senderDevice: string;
	sentAt: number;
	replyTo?: string;
	payload: TPayload;
}

/** Detached-signature wrapper sealed inside an outer sealedRecord. */
export interface ShareEnvelopeWire {
	/** Exact UTF-8 JSON string signed by senderSig (avoids float/key re-canonicalization). */
	body: string;
	/** Base64url canonical low-S ECDSA P-256 signature over "harness/share/v1/envelope\0" || utf8(body). */
	senderSig: string;
}

/** Result of opening a ShareEnvelope: either a verified v1 envelope or a safe future-version notice. */
export type ShareOpenedEnvelope<
	TPayload extends Record<string, SealedJsonValue> = Record<string, SealedJsonValue>
> =
	| {
			status: 'ok';
			envelope: ShareEnvelopeBody<TPayload>;
			objectId: string;
			revision: number;
	  }
	| {
			status: 'unsupported-version';
			unverifiedFutureVersion: true;
			v: number;
			minReaderVersion: number;
			senderHarnessVersion: string;
			id: string;
			channelKind: string;
			sentAt: number;
	  };

/** Local TOFU pin binding a normalized email to an actorId and their sealed_chain head. */
export interface SharePeerPin {
	email: string;
	actorId: string;
	chainPin: SealedChainPin;
}

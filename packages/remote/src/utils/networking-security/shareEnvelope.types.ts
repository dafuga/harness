// @harness-uid u_nsjrz6ex4w
import type {
	ScopeKeys,
	SealedChainState,
	SealedDeviceKeys,
	SealedJsonValue
} from '../../models/networking-security/Sealed.types';
import type {
	ShareChainState,
	ShareResourceKind
} from '../../models/networking-security/Share.types';

/** Input required to sign and seal a versioned ShareEnvelope inside a sealedRecord. */
export interface SealShareEnvelopeInput<
	TPayload extends Record<string, SealedJsonValue> = Record<string, SealedJsonValue>
> {
	keys: ScopeKeys;
	chain: ShareChainState;
	senderAccount: string;
	signer: SealedDeviceKeys;
	senderHarnessVersion: string;
	channelKind: ShareResourceKind;
	type: string;
	id: string;
	objectId: Uint8Array;
	revision: number;
	sentAt: number;
	replyTo?: string;
	payload: TPayload;
}

/** Input required to open and cryptographically verify a ShareEnvelope. */
export interface OpenShareEnvelopeInput {
	keys: ScopeKeys;
	chain: ShareChainState;
	peerChains: Record<string, SealedChainState>;
	envelope: Uint8Array;
	/** Epoch floor for newly arriving ops after a drained read; never passed for snapshots. */
	minAcceptedEpoch?: number;
}

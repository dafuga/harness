// @harness-uid u_rkqk755qw6
import type {
	RawScopeKeys,
	ScopeKeys,
	SealedDeviceKeys,
	SealedDevicePublic
} from '../../models/networking-security/Sealed.types';
import type { ShareChainState, ShareGrant } from '../../models/networking-security/Share.types';

/** HPKE info bytes: "harness/share/v1/grant\0" || canonical({epoch, recipientAccount, recipientDevice, resource}). */
export function shareGrantInfo(
	grant: Pick<ShareGrant, 'resource' | 'epoch' | 'recipientAccount' | 'recipientDevice'>
): Uint8Array {
	void grant;
	throw new Error('Not implemented');
}

/**
 * Wraps raw resource keys (dataKey || indexKey) for one verified `admin` device using
 * RFC 9180 HPKE base mode DHKEM(P-256, HKDF-SHA256) / HKDF-SHA256 / AES-256-GCM.
 * Refuses non-admin (`bot` or `recovery`) devices.
 */
export async function shareGrant(
	raw: RawScopeKeys,
	recipientAccount: string,
	device: Pick<SealedDevicePublic, 'deviceId' | 'kemPublic' | 'role'>
): Promise<ShareGrant> {
	void raw;
	void recipientAccount;
	void device;
	throw new Error('Not implemented');
}

/**
 * Unwraps a cross-user HPKE resource key grant for this device, verifies the verified share_chain
 * grants that epoch to `recipientAccount`, and checks `shareCommitment(raw)` against the chain's
 * recorded epoch commitment before returning imported ScopeKeys.
 */
export async function openShareGrant(
	grant: ShareGrant,
	self: SealedDeviceKeys,
	recipientAccount: string,
	chain: ShareChainState
): Promise<ScopeKeys> {
	void grant;
	void self;
	void recipientAccount;
	void chain;
	throw new Error('Not implemented');
}

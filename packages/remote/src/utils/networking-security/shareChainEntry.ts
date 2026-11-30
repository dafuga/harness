// @harness-uid u_2722pzahst
import type { RawScopeKeys, SealedDeviceKeys } from '../../models/networking-security/Sealed.types';
import type {
	ShareChainEntry,
	UnsignedShareChainEntry
} from '../../models/networking-security/Share.types';

/** SHA-256("harness/share/v1/commit\0" || resourceId(16) || epoch(u32be) || dataKey(32) || indexKey(32)). */
export async function shareCommitment(raw: RawScopeKeys): Promise<Uint8Array> {
	void raw;
	throw new Error('Not implemented');
}

/** Domain-separated canonical signed bytes for a share_chain entry. */
export function shareChainEntryBytes(entry: UnsignedShareChainEntry): Uint8Array {
	void entry;
	throw new Error('Not implemented');
}

/** Signs a share_chain entry with canonical low-S ECDSA P-256 SHA-256. */
export async function shareChainEntry(
	signer: SealedDeviceKeys,
	entry: UnsignedShareChainEntry
): Promise<ShareChainEntry> {
	void signer;
	void entry;
	throw new Error('Not implemented');
}

/** Verifies a canonical low-S ECDSA P-256 signature on a share_chain entry (rejects high-S). */
export async function verifyShareChainEntry(
	entry: ShareChainEntry,
	signingPublic: string
): Promise<boolean> {
	void entry;
	void signingPublic;
	throw new Error('Not implemented');
}

/** Hex SHA-256 of canonical signed share_chain entry; used as the next entry's `prev`. */
export async function shareChainEntryHash(entry: ShareChainEntry): Promise<string> {
	void entry;
	throw new Error('Not implemented');
}

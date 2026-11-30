// @harness-uid u_2722pzahst
import type { RawScopeKeys, SealedDeviceKeys } from '../../models/networking-security/Sealed.types';
import type {
	ShareChainEntry,
	UnsignedShareChainEntry
} from '../../models/networking-security/Share.types';
import { ShareError } from '../../models/networking-security/ShareError';
import {
	concatBytes,
	cryptoSource,
	fromBase64Url,
	remoteBytes,
	sha256,
	toBase64Url,
	toHex
} from './remoteBytes';
import { sealedCanonical } from './sealedChainEntry';
import { sealedSigningCurve } from './sealedDevice';
import { sealedU32 } from './sealedScopeKeys';
import { isP256LowS, shareEcdsaLowS } from './shareEcdsaLowS';

const commitLabel = remoteBytes('harness/share/v1/commit\0');
const sigAlg = { name: 'ECDSA', hash: 'SHA-256' } as const;

/** SHA-256("harness/share/v1/commit\0" || resourceId(16) || epoch(u32be) || dataKey(32) || indexKey(32)). */
export async function shareCommitment(raw: RawScopeKeys): Promise<Uint8Array> {
	if (raw.scopeId.length !== 16 || raw.dataKey.length !== 32 || raw.indexKey.length !== 32) {
		throw new ShareError('INVALID_INPUT', 'Resource key sizes are invalid.');
	}
	if (!Number.isInteger(raw.epoch) || raw.epoch < 0 || raw.epoch > 0xffffffff) {
		throw new ShareError('INVALID_INPUT', 'Resource epoch is out of range.');
	}
	return sha256(
		concatBytes(commitLabel, raw.scopeId, sealedU32(raw.epoch), raw.dataKey, raw.indexKey)
	);
}

/** Domain-separated canonical signed bytes for a share_chain entry. */
export function shareChainEntryBytes(entry: UnsignedShareChainEntry): Uint8Array {
	const { at, body, byAccount, byDevice, prev, resource, seq } = entry;
	return remoteBytes(
		'harness/share/v1/chain\0' +
			sealedCanonical({ at, body, byAccount, byDevice, prev, resource, seq })
	);
}

/** Signs a share_chain entry with canonical low-S ECDSA P-256 SHA-256. */
export async function shareChainEntry(
	signer: SealedDeviceKeys,
	entry: UnsignedShareChainEntry
): Promise<ShareChainEntry> {
	const unsigned = { ...entry, byDevice: signer.deviceId };
	const rawSig = await crypto.subtle.sign(
		sigAlg,
		signer.signing.privateKey,
		cryptoSource(shareChainEntryBytes(unsigned))
	);
	return { ...unsigned, sig: toBase64Url(shareEcdsaLowS(new Uint8Array(rawSig))) };
}

/** Verifies a canonical low-S ECDSA P-256 signature on a share_chain entry (rejects high-S). */
export async function verifyShareChainEntry(
	entry: ShareChainEntry,
	signingPublic: string
): Promise<boolean> {
	try {
		const sig = fromBase64Url(entry.sig);
		if (!isP256LowS(sig)) return false;
		const key = await crypto.subtle.importKey(
			'raw',
			cryptoSource(fromBase64Url(signingPublic)),
			sealedSigningCurve,
			false,
			['verify']
		);
		return await crypto.subtle.verify(
			sigAlg,
			key,
			cryptoSource(sig),
			cryptoSource(shareChainEntryBytes(entry))
		);
	} catch {
		return false;
	}
}

/** Hex SHA-256 of canonical signed share_chain entry; used as the next entry's `prev`. */
export async function shareChainEntryHash(entry: ShareChainEntry): Promise<string> {
	const { at, body, byAccount, byDevice, prev, resource, seq, sig } = entry;
	return toHex(
		await sha256(
			remoteBytes(sealedCanonical({ at, body, byAccount, byDevice, prev, resource, seq, sig }))
		)
	);
}

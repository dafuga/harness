// @harness-uid u_rkqk755qw6
import { Aes256Gcm, CipherSuite, DhkemP256HkdfSha256, HkdfSha256 } from '@hpke/core';
import type {
	RawScopeKeys,
	ScopeKeys,
	SealedDeviceKeys,
	SealedDevicePublic
} from '../../models/networking-security/Sealed.types';
import type { ShareChainState, ShareGrant } from '../../models/networking-security/Share.types';
import { ShareError } from '../../models/networking-security/ShareError';
import { concatBytes, fromBase64Url, remoteBytes, safeEqual, toBase64Url } from './remoteBytes';
import { sealedCanonical } from './sealedChainEntry';
import { sealedScopeKeys } from './sealedScopeKeys';
import { shareCommitment } from './shareChainEntry';

let cachedSuite: CipherSuite | undefined;
const suite = (): CipherSuite =>
	(cachedSuite ??= new CipherSuite({
		kem: new DhkemP256HkdfSha256(),
		kdf: new HkdfSha256(),
		aead: new Aes256Gcm()
	}));

const buffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer;

const own = <T>(map: Record<number, T>, key: number): T | undefined =>
	Object.hasOwn(map, key) ? map[key] : undefined;

function validateRawKeys(raw: RawScopeKeys): void {
	if (raw.scopeId.length !== 16 || raw.dataKey.length !== 32 || raw.indexKey.length !== 32) {
		throw new ShareError('INVALID_INPUT', 'Resource key sizes are invalid.');
	}
	if (!Number.isInteger(raw.epoch) || raw.epoch < 0 || raw.epoch > 0xffffffff) {
		throw new ShareError('INVALID_INPUT', 'Resource epoch is out of range.');
	}
}

function decodeResourceId(resource: string): Uint8Array {
	try {
		const scopeId = fromBase64Url(resource);
		if (scopeId.length !== 16) {
			throw new ShareError('GRANT_INVALID', 'Grant resource identifier has invalid length.');
		}
		return scopeId;
	} catch (error) {
		if (error instanceof ShareError) throw error;
		throw new ShareError('GRANT_INVALID', 'Grant resource identifier is invalid.');
	}
}

function authorizeGrantEpoch(
	grant: ShareGrant,
	self: SealedDeviceKeys,
	recipientAccount: string,
	chain: ShareChainState
): { scopeId: Uint8Array; expectedCommitment: string } {
	if (
		grant.resource !== chain.resource ||
		grant.recipientAccount !== recipientAccount ||
		grant.recipientDevice !== self.deviceId
	) {
		throw new ShareError('GRANT_INVALID', 'Grant is for another resource, account, or device.');
	}
	const scopeId = decodeResourceId(grant.resource);
	if (!own(chain.roleByEpoch, grant.epoch)?.[recipientAccount]) {
		throw new ShareError('FORBIDDEN', 'Chain does not grant this epoch to recipient account.');
	}
	const expectedCommitment = own(chain.commitments, grant.epoch);
	if (!expectedCommitment) {
		throw new ShareError('GRANT_INVALID', 'Chain has no commitment for grant epoch.');
	}
	return { scopeId, expectedCommitment };
}

async function unwrapGrantPlaintext(
	grant: ShareGrant,
	self: SealedDeviceKeys
): Promise<Uint8Array> {
	try {
		const opened = await suite().open(
			{
				recipientKey: self.kem,
				enc: buffer(fromBase64Url(grant.enc)),
				info: buffer(shareGrantInfo(grant))
			},
			buffer(fromBase64Url(grant.ct))
		);
		return new Uint8Array(opened);
	} catch {
		throw new ShareError('GRANT_INVALID', 'Grant failed HPKE authentication.');
	}
}

async function importVerifiedScopeKeys(
	scopeId: Uint8Array,
	epoch: number,
	plain: Uint8Array,
	expectedCommitment: string
): Promise<ScopeKeys> {
	if (plain.length !== 64) {
		throw new ShareError('GRANT_INVALID', 'Grant holds an invalid key payload length.');
	}
	const raw: RawScopeKeys = {
		scopeId,
		epoch,
		dataKey: plain.slice(0, 32),
		indexKey: plain.slice(32)
	};
	try {
		const computed = await shareCommitment(raw);
		if (!safeEqual(toBase64Url(computed), expectedCommitment)) {
			throw new ShareError('COMMITMENT_MISMATCH', 'Grant keys do not match chain commitment.');
		}
		const keys = await sealedScopeKeys(raw);
		return { ...keys, commitment: computed };
	} finally {
		raw.dataKey.fill(0);
		raw.indexKey.fill(0);
	}
}

/** HPKE info bytes: "harness/share/v1/grant\0" || canonical({epoch, recipientAccount, recipientDevice, resource}). */
export function shareGrantInfo(
	grant: Pick<ShareGrant, 'resource' | 'epoch' | 'recipientAccount' | 'recipientDevice'>
): Uint8Array {
	return remoteBytes(
		'harness/share/v1/grant\0' +
			sealedCanonical({
				epoch: grant.epoch,
				recipientAccount: grant.recipientAccount,
				recipientDevice: grant.recipientDevice,
				resource: grant.resource
			})
	);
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
	if (device.role !== 'admin') {
		throw new ShareError('FORBIDDEN', 'Cross-user grants require an admin device.');
	}
	validateRawKeys(raw);
	const context = {
		resource: toBase64Url(raw.scopeId),
		epoch: raw.epoch,
		recipientAccount,
		recipientDevice: device.deviceId
	};
	const recipientPublicKey = await suite().kem.deserializePublicKey(
		buffer(fromBase64Url(device.kemPublic))
	);
	const plain = concatBytes(raw.dataKey, raw.indexKey);
	try {
		const sealed = await suite().seal(
			{ recipientPublicKey, info: buffer(shareGrantInfo(context)) },
			plain.buffer as ArrayBuffer
		);
		return {
			...context,
			enc: toBase64Url(new Uint8Array(sealed.enc)),
			ct: toBase64Url(new Uint8Array(sealed.ct))
		};
	} finally {
		plain.fill(0);
	}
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
	const { scopeId, expectedCommitment } = authorizeGrantEpoch(grant, self, recipientAccount, chain);
	const plain = await unwrapGrantPlaintext(grant, self);
	try {
		return await importVerifiedScopeKeys(scopeId, grant.epoch, plain, expectedCommitment);
	} finally {
		plain.fill(0);
	}
}

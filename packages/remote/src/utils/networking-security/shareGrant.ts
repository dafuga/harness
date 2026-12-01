// @harness-uid u_rkqk755qw6
import { Aes256Gcm, CipherSuite, DhkemP256HkdfSha256, HkdfSha256 } from '@hpke/core';
import type {
	RawScopeKeys,
	ScopeKeys,
	SealedChainDevice,
	SealedChainState,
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

const own = <T>(map: Record<string, T>, key: string | number): T | undefined =>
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
		if (scopeId.length === 16) return scopeId;
	} catch {
		// Falls through to the one typed rejection.
	}
	throw new ShareError('GRANT_INVALID', 'Grant resource identifier is invalid.');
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
		const [enc, info] = [buffer(fromBase64Url(grant.enc)), buffer(shareGrantInfo(grant))];
		const context = { recipientKey: self.kem, enc, info };
		return new Uint8Array(await suite().open(context, buffer(fromBase64Url(grant.ct))));
	} catch {
		throw new ShareError('GRANT_INVALID', 'Grant failed HPKE authentication.');
	}
}

/**
 * The only holder of unwrapped keys: opens the grant, checks `shareCommitment`, lends the bytes to
 * `use` and zeroes them however it ends. Stays private; `use` must not return or keep `raw`.
 */
async function withVerifiedRawKeys<T>(
	grant: ShareGrant,
	self: SealedDeviceKeys,
	authorized: { scopeId: Uint8Array; expectedCommitment: string },
	use: (raw: RawScopeKeys, commitment: Uint8Array) => Promise<T>
): Promise<T> {
	const plain = await unwrapGrantPlaintext(grant, self);
	try {
		if (plain.length !== 64) {
			throw new ShareError('GRANT_INVALID', 'Grant holds an invalid key payload length.');
		}
		const { scopeId, expectedCommitment } = authorized;
		const [dataKey, indexKey] = [plain.subarray(0, 32), plain.subarray(32)];
		const raw: RawScopeKeys = { scopeId, epoch: grant.epoch, dataKey, indexKey };
		const computed = await shareCommitment(raw);
		if (!safeEqual(toBase64Url(computed), expectedCommitment)) {
			throw new ShareError('COMMITMENT_MISMATCH', 'Grant keys do not match chain commitment.');
		}
		return await use(raw, computed);
	} finally {
		plain.fill(0);
	}
}

/** A rewrap stays in the current epoch and inside one accepted account's active admin devices. */
function authorizeRewrap(
	grant: ShareGrant,
	self: SealedDeviceKeys,
	chain: ShareChainState,
	target: { sealed: SealedChainState; deviceId: string }
): SealedChainDevice {
	const { account, devices } = target.sealed;
	const status = own(chain.members, account)?.status;
	if (account !== grant.recipientAccount || status !== 'accepted') {
		throw new ShareError('FORBIDDEN', 'Rewrap stays inside one accepted member account.');
	}
	if (grant.epoch !== chain.epoch) {
		throw new ShareError('EPOCH_MISMATCH', 'Only the current epoch can be rewrapped.');
	}
	const [source, next] = [self.deviceId, target.deviceId].map((id) => own(devices, id));
	if (![source, next].every((device) => device?.active && device.role === 'admin')) {
		throw new ShareError('FORBIDDEN', 'Rewrap requires two active admin devices.');
	}
	return next as SealedChainDevice;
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
 * Wraps raw dataKey || indexKey for one verified `admin` device (never `bot` or `recovery`) with
 * RFC 9180 HPKE base mode DHKEM(P-256, HKDF-SHA256) / HKDF-SHA256 / AES-256-GCM.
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

/** Unwraps this device's grant into non-extractable ScopeKeys once chain role and commitment match. */
export async function openShareGrant(
	grant: ShareGrant,
	self: SealedDeviceKeys,
	recipientAccount: string,
	chain: ShareChainState
): Promise<ScopeKeys> {
	const authorized = authorizeGrantEpoch(grant, self, recipientAccount, chain);
	return withVerifiedRawKeys(grant, self, authorized, async (raw, commitment) => ({
		...(await sealedScopeKeys(raw)),
		commitment
	}));
}

/**
 * Self-device enrollment: wraps this device's current-epoch keys for another active admin device of
 * the same account. Never changes which accounts can read an epoch and never returns raw keys.
 */
export async function rewrapShareGrant(
	grant: ShareGrant,
	self: SealedDeviceKeys,
	chain: ShareChainState,
	target: { sealed: SealedChainState; deviceId: string }
): Promise<ShareGrant> {
	const { deviceId, kemPublic } = authorizeRewrap(grant, self, chain, target); // copy before await
	const device = { deviceId, kemPublic, role: 'admin' as const };
	const account = grant.recipientAccount;
	const authorized = authorizeGrantEpoch(grant, self, account, chain);
	return withVerifiedRawKeys(grant, self, authorized, (raw) => shareGrant(raw, account, device));
}

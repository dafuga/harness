// @harness-uid u_5eoo74k57m
import type { VaultDeviceRepository } from '../../../repositories/accounts-access/VaultDeviceRepository';
import { VaultBrokerError } from '../../../validators/accounts-access/VaultBrokerError';
import type { VaultProof } from '../../../validators/accounts-access/VaultWireValidator.types';
import { privateBrowserPhonePaths as paths } from '../PrivateBrowserPhoneService';

/**
 * Screens one attempt's phone requests. The container ends the attempt on the first bad one, so
 * forged and repeated requests are refused here and cannot be used to block Daniel's unlock.
 */
export class UnlockRequests {
	private readonly starts = new Set<string>();
	private readonly nonces = new Map<string, string>();

	constructor(
		private readonly devices: Pick<VaultDeviceRepository, 'isSigned'>,
		private readonly deviceId: string
	) {}

	/** The path a challenge is for, or undefined when it is not about the unlock. */
	begin(proof: VaultProof): string | undefined {
		const path = requestedPath(proof);
		if (proof.deviceId !== this.deviceId) return undefined;
		if (path !== paths.offer && path !== paths.submit) return undefined;
		this.authenticate(paths.challenge, proof);
		if (this.starts.has(proof.nonce)) throw refused();
		this.starts.add(proof.nonce);
		return path;
	}

	issued(nonce: string, path: string): void {
		this.nonces.set(nonce, path);
	}

	/** True once for a signed request that answers a challenge this attempt's container issued. */
	claim(path: string, proof: VaultProof): boolean {
		if (proof.deviceId !== this.deviceId || this.nonces.get(proof.nonce) !== path) return false;
		this.authenticate(path, proof);
		return this.nonces.delete(proof.nonce);
	}

	private authenticate(path: string, proof: VaultProof): void {
		if (!this.devices.isSigned(path, proof)) throw refused();
	}
}

function requestedPath(proof: VaultProof): unknown {
	try {
		const body = JSON.parse(Buffer.from(proof.payload, 'base64url').toString('utf8')) as unknown;
		return (body as { path?: unknown } | null)?.path;
	} catch {
		return undefined;
	}
}

function refused(): VaultBrokerError {
	return new VaultBrokerError(401, 'Device proof is invalid or expired.');
}

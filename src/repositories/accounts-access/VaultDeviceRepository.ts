// @harness-uid u_dbz3ravmb5
import { randomBytes, type KeyObject } from 'node:crypto';
import { VaultSealAdapter } from '../../adapters/accounts-access/VaultSealAdapter';
import type { VaultApprovalBinding } from '../../adapters/accounts-access/VaultSealAdapter.types';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { VaultBrokerError } from '../../validators/accounts-access/VaultBrokerError';
import type { VaultProof } from '../../validators/accounts-access/VaultWireValidator.types';
import type {
	VaultChallenge,
	VaultChallengeEntry,
	VaultDevice,
	VaultSignedChallengeScope
} from './VaultDeviceRepository.types';

export const vaultChallengeMs = 30_000;
const maxChallenges = 64;

/**
 * The enrolled phones and their outstanding single-use challenges. Every proof must answer a
 * challenge issued to the same device, inside its 30 s window, signed by the pinned key.
 */
export class VaultDeviceRepository {
	private readonly pins = new Map<string, ReturnType<typeof parseDevicePin>>();
	private readonly challenges = new Map<string, VaultChallengeEntry>();
	private readonly signedChallenges = new Map<string, VaultChallengeEntry>();
	private readonly signedStarts = new Map<string, number>();

	constructor(
		devices: readonly VaultDevice[],
		private readonly origin: string,
		private readonly seal = new VaultSealAdapter(),
		private readonly now: () => number = Date.now
	) {
		for (const device of devices) this.enroll(device);
	}

	/** Pins a phone the executor has verified, refusing conflicting pins for the same id. */
	enroll(device: VaultDevice): void {
		this.pins.set(device.id, parseDevicePin(device, this.seal, this.pins.get(device.id)?.device));
	}

	issue(deviceId: string): VaultChallenge {
		this.approver(deviceId);
		return this.issueFor(deviceId);
	}

	/** Verify the enrolled signer before minting a nonce scoped to its requested path. */
	issueSigned(proof: VaultProof, scope: VaultSignedChallengeScope): VaultChallenge {
		this.verifyProof(this.approver(proof.deviceId).key, scope.requestPath, proof);
		const now = this.now();
		if (scope.expiresAt <= now || scope.expiresAt > now + vaultChallengeMs) refuse();
		for (const [nonce, expiresAt] of this.signedStarts) {
			if (expiresAt <= now) this.signedStarts.delete(nonce);
		}
		if (this.signedStarts.has(proof.nonce)) refuse();
		checkCapacity(this.signedStarts.size);
		const challenge = this.issueFor(proof.deviceId, scope.responsePath);
		this.signedStarts.set(proof.nonce, scope.expiresAt);
		return challenge;
	}

	private issueFor(deviceId: string, path?: string): VaultChallenge {
		// Unsigned queue polling has a separate budget from paired private entry.
		const pending = path === undefined ? this.challenges : this.signedChallenges;
		const now = this.now();
		for (const [nonce, entry] of pending) {
			if (entry.expiresAt <= now) pending.delete(nonce);
		}
		checkCapacity(pending.size);
		const nonce = randomBytes(32).toString('base64url');
		const expiresAt = now + vaultChallengeMs;
		pending.set(nonce, { device: deviceId, expiresAt, path });
		return { nonce, expiresAt };
	}

	/** Verifies a V1 proof for a device route such as the queue read. */
	authenticate(path: string, proof: VaultProof, scope?: 'required'): void {
		const { key } = this.approver(proof.deviceId);
		this.consume(proof, path, scope);
		this.verifyProof(key, path, proof);
	}

	/** Verifies a V1 decision-route proof (private fields, viewer grant) with the decision key. */
	authenticateDecisionRoute(path: string, proof: VaultProof, scope?: 'required'): void {
		const key = this.approver(proof.deviceId).decisionKey;
		this.consume(proof, path, scope);
		this.verifyProof(key, path, proof);
	}

	/** Verifies a V2 decision proof against the scope the broker recorded for the request. */
	authenticateDecision(proof: VaultProof, binding: VaultApprovalBinding): void {
		const key = this.approver(proof.deviceId).decisionKey;
		this.consume(proof, '/v1/device/decision');
		const input = this.seal.approvalSigningInput(this.origin, proof, binding);
		if (!this.seal.isAuthentic(key, input, proof.signature)) refuse();
	}

	/** The enrolled approver's public record, for pinning it inside an executor's container. */
	approverDevice(deviceId: string): VaultDevice {
		return { ...this.approver(deviceId).device };
	}

	/** Checks the enrolled signature only. The caller owns the nonce and its single use. */
	isSigned(path: string, proof: VaultProof): boolean {
		const pin = this.approver(proof.deviceId);
		const key = path === '/v1/private-browser/submit' ? pin.decisionKey : pin.key;
		const input = this.seal.deviceSigningInput(this.origin, path, proof);
		return this.seal.isAuthentic(key, input, proof.signature);
	}

	private verifyProof(key: KeyObject, path: string, proof: VaultProof): void {
		const input = this.seal.deviceSigningInput(this.origin, path, proof);
		if (!this.seal.isAuthentic(key, input, proof.signature)) refuse();
	}

	private consume(proof: VaultProof, path: string, scope?: 'required'): void {
		const pending = this.signedChallenges.has(proof.nonce)
			? this.signedChallenges
			: this.challenges;
		const challenge = pending.get(proof.nonce);
		pending.delete(proof.nonce);
		if (
			challenge?.device !== proof.deviceId ||
			challenge.expiresAt <= this.now() ||
			((scope === 'required' || challenge.path !== undefined) && challenge.path !== path)
		) {
			refuse();
		}
	}

	private approver(deviceId: string) {
		const pin = this.pins.get(deviceId);
		if (!pin) throw new VaultBrokerError(401, 'Device is not enrolled.');
		if (pin.device.role !== 'approver') {
			throw new VaultBrokerError(403, 'The device role does not allow approvals.');
		}
		return pin;
	}
}

function checkCapacity(size: number) {
	if (size >= maxChallenges) throw new VaultBrokerError(429, 'Too many device challenges.');
}

function refuse(): never {
	throw new VaultBrokerError(401, 'Device proof is invalid or expired.');
}

function parseDevicePin(device: VaultDevice, seal: VaultSealAdapter, held?: VaultDevice) {
	if (
		held &&
		(held.role !== device.role ||
			held.signingKey !== device.signingKey ||
			held.decisionKey !== device.decisionKey)
	)
		throw new ExpectedCliError('Conflicting enrolled device records.');
	const key = seal.signingKey(device.signingKey);
	// Legacy devices keep their existing verifier only until a decision key is pinned.
	if (device.decisionKey === undefined) return { device, key, decisionKey: key };
	const decisionKey = seal.signingKey(device.decisionKey);
	if (key.equals(decisionKey)) {
		throw new ExpectedCliError('Decision key must differ from signing key.');
	}
	return { device, key, decisionKey };
}

export type { VaultChallenge, VaultDevice } from './VaultDeviceRepository.types';

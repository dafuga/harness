// @harness-uid u_xwkimz47da
import { z } from 'zod';
import { VaultSealAdapter } from '../../adapters/accounts-access/VaultSealAdapter';
import type { VaultChallenge } from '../../repositories/accounts-access/VaultDeviceRepository.types';
import { VaultBrokerError } from '../../validators/accounts-access/VaultBrokerError';
import { VaultWireValidator } from '../../validators/accounts-access/VaultWireValidator';
import type { VaultProof } from '../../validators/accounts-access/VaultWireValidator.types';
import type {
	PendingPhoneOffer,
	PrivateBrowserDelivery,
	PrivateBrowserFieldScope,
	PrivateBrowserPhoneConfig,
	PrivateBrowserPhoneOffer
} from './PrivateBrowserPhoneService.types';
import {
	approvedSeal,
	fieldScope,
	refusesOffer
} from './private-browser-phone-service/offerAnswer';
import { deliverSealedField, prepareCardOffer } from './private-browser-phone-service/cardOffer';

export const privateBrowserPhonePaths = {
	challenge: '/v1/private-browser/challenge',
	offer: '/v1/private-browser/offer',
	submit: '/v1/private-browser/submit',
	viewerGrant: '/v1/private-browser/viewer-grant'
} as const;
const deliveryMs = 60_000;
const reviewedScope = z.strictObject(fieldScope);
const offerQuery = z.strictObject({});
const viewerGrantRequest = z.strictObject({ code: z.string().regex(/^\d{6}$/u) });
const challengeRequest = z.strictObject({
	path: z.enum([
		privateBrowserPhonePaths.offer,
		privateBrowserPhonePaths.submit,
		privateBrowserPhonePaths.viewerGrant
	]),
	expiresAt: z.number().int()
});

/** Executor-side handoff for a single reviewed field, using the Vault's enrolled device and seal. */
export class PrivateBrowserPhoneService {
	private readonly now: () => number;
	private readonly wire = new VaultWireValidator();
	private pending?: PendingPhoneOffer;

	constructor(private readonly config: PrivateBrowserPhoneConfig) {
		this.now = config.now ?? Date.now;
	}

	/** Only the trusted executor calls offer, using a reviewed field and the observed tab. */
	offer(
		requestId: string,
		deviceId: string,
		scope: PrivateBrowserFieldScope
	): PrivateBrowserPhoneOffer | undefined {
		if (!this.config.gate.permitsInput(requestId, deviceId)) return undefined;
		if (this.pending?.offer.requestId === requestId) return undefined;
		const checked = reviewedScope.safeParse(scope);
		if (!checked.success) return undefined;
		scope = checked.data;
		const key = new VaultSealAdapter().runnerKey();
		const offer = {
			...scope,
			requestId,
			runnerPublicKey: key.publicKey,
			runnerFingerprint: key.fingerprint,
			expiresAt: this.now() + deliveryMs
		};
		this.pending = { offer, scope: { ...scope }, deviceId, key };
		return copyOffer(offer);
	}

	async offerCard(
		requestId: string,
		deviceId: string,
		scope: Omit<
			PrivateBrowserFieldScope,
			'origin' | 'path' | 'recipeDigest' | 'action' | 'field' | 'fields'
		>
	): Promise<PrivateBrowserPhoneOffer | undefined> {
		const prepared = await prepareCardOffer(this.config.cardFormGuard, scope);
		const offer = prepared && this.offer(requestId, deviceId, prepared.scope);
		if (offer && this.pending) this.pending.cardPin = prepared.pin;
		return offer;
	}

	challenge(proof: VaultProof): VaultChallenge {
		const payload = payloadOf(proof);
		const { path, expiresAt } = this.wire.json(challengeRequest, payload, 'challenge request');
		if (path === privateBrowserPhonePaths.viewerGrant) viewerGranter(this.config, proof.deviceId);
		return this.config.devices.issueSigned(proof, {
			requestPath: privateBrowserPhonePaths.challenge,
			responsePath: path,
			expiresAt
		});
	}

	/** Grants the pending viewer only after a fresh decision-key signature from the assigned approver. */
	async grantViewer(proof: VaultProof): Promise<boolean> {
		const { approve } = viewerGranter(this.config, proof.deviceId);
		const route = privateBrowserPhonePaths.viewerGrant;
		this.config.devices.authenticateDecisionRoute(route, proof, 'required');
		const { code } = this.wire.json(viewerGrantRequest, payloadOf(proof), 'viewer grant');
		return approve(code);
	}

	/** An enrolled device can discover only its own currently usable offer. */
	activeOffer(proof: VaultProof): PrivateBrowserPhoneOffer | undefined {
		this.config.devices.authenticate(privateBrowserPhonePaths.offer, proof);
		this.wire.json(offerQuery, payloadOf(proof), 'offer query');
		const pending = this.pending;
		if (pending?.deviceId !== proof.deviceId) return undefined;
		const { offer } = pending;
		if (
			this.now() >= offer.expiresAt ||
			!this.config.gate.permitsInput(offer.requestId, proof.deviceId)
		) {
			return undefined;
		}
		return copyOffer(offer);
	}

	/** What the offer route answers: the active offer with the executor's signature over it. */
	signedOffer(proof: VaultProof) {
		const offer = this.activeOffer(proof);
		const signature = offer && this.config.signOffer(proof.deviceId, offer);
		return { offer: offer ?? null, signature };
	}

	async submit(proof: VaultProof): Promise<PrivateBrowserDelivery> {
		const pending = this.pending;
		const { deviceId } = proof;
		if (pending?.deviceId !== deviceId || this.now() >= pending.offer.expiresAt)
			return 'unavailable';
		const { requestId } = pending.offer;
		this.config.devices.authenticateDecisionRoute(privateBrowserPhonePaths.submit, proof);
		try {
			const refused = refusesOffer(proof, requestId);
			const sealed = refused ? undefined : approvedSeal(this.wire, pending.offer, proof);
			if (!refused && !sealed) return 'unavailable';
			this.pending = undefined;
			if (!sealed) {
				await this.config.gate.cancel(requestId);
				return 'refused';
			}
			const completed = await this.config.gate.nativeInput(requestId, deviceId, (signal) =>
				deliverSealedField(
					{ config: this.config, wire: this.wire, now: this.now },
					pending,
					sealed,
					signal
				)
			);
			return completed ? 'completed' : 'unavailable';
		} catch {
			return 'unavailable';
		}
	}
}

function payloadOf({ payload }: VaultProof): Buffer {
	return Buffer.from(payload, 'base64url');
}

function viewerGranter({ viewerGrant }: PrivateBrowserPhoneConfig, deviceId: string) {
	if (!viewerGrant) throw new VaultBrokerError(404, 'Viewer enrollment is unavailable.');
	if (viewerGrant.deviceId !== deviceId) throw new VaultBrokerError(403, 'Viewer grant refused.');
	return viewerGrant;
}

function copyOffer(offer: PrivateBrowserPhoneOffer): PrivateBrowserPhoneOffer {
	return offer.fields ? { ...offer, fields: [...offer.fields] } : { ...offer };
}

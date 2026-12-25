// @harness-uid u_5eoo74k57m
import { clearTimeout, setTimeout } from 'node:timers';
import { z } from 'zod';
import { VaultBrokerError } from '../../validators/accounts-access/VaultBrokerError';
import type { VaultProof } from '../../validators/accounts-access/VaultWireValidator.types';
import { privateBrowserPhonePaths as paths } from './PrivateBrowserPhoneService';
import type { PrivateBrowserDelivery } from './PrivateBrowserPhoneService.types';
import type { PrivateBrowserKind } from './PrivateBrowserSwitchService.types';
import type {
	PrivateBrowserLockReason,
	PrivateBrowserProfilePhase,
	PrivateBrowserProfileStatus,
	PrivateBrowserUnlockConfig
} from './PrivateBrowserUnlockService.types';
import { UnlockRequests } from './private-browser-unlock-service/UnlockRequests';
import { exchange } from './private-browser-unlock-service/exchange';
import { allowsReopen, profileOffer } from './private-browser-unlock-service/profileOffer';

const unlockWindowMs = 60_000;
const challengeReply = z.strictObject({ nonce: z.string(), expiresAt: z.number().int() });
const submitReply = z.strictObject({ status: z.literal('completed') });

/**
 * Opens one encrypted browser profile at a time. The key stays on the phone: this service starts
 * the locked container and carries the phone's signed exchange to it, and sees only sealed bytes.
 * Anything but a completed approval stops the container, which leaves the profile locked.
 */
export class PrivateBrowserUnlockService {
	private readonly now: () => number;
	private phase: PrivateBrowserProfilePhase = 'locked';
	private reason?: PrivateBrowserLockReason;
	private expiresAt = 0;
	private expiry?: ReturnType<typeof setTimeout>;
	private requests?: UnlockRequests;
	readonly unlocked = () => this.phase === 'unlocked';
	/** The iPhone has been asked, or is about to be. */
	readonly opening = () => this.phase === 'starting' || this.phase === 'waiting';
	/** Why it is locked now, when that is known. */
	readonly lockedBy = () => (this.phase === 'locked' ? this.reason : undefined);
	/** The one reopening this session's approval covers. True once at most. */
	readonly takeReopen = () => this.unlocked() && this.requests?.takeReopen() === true;

	constructor(private readonly config: PrivateBrowserUnlockConfig) {
		this.now = config.now ?? Date.now;
	}

	/** The current phase, after checking that an open browser is still there. */
	async status(): Promise<PrivateBrowserProfileStatus> {
		const { container } = this.config;
		if (this.unlocked() && !(await container.running().catch(() => false))) {
			if (this.unlocked()) await this.lock('stopped');
		}
		return describe(container.name, this.phase, this.expiresAt, this.reason);
	}

	/** Locks a browser that outlived an earlier executor, so nothing stays open unwatched. */
	async recover(): Promise<void> {
		await this.config.container.stop().catch(() => false);
	}

	/** Starts the locked container and waits for the phone. Every call needs a new approval. */
	async open(browser?: PrivateBrowserKind): Promise<boolean> {
		if (this.phase !== 'locked') return false;
		this.phase = 'starting';
		const { container, devices, deviceId, windowMs = unlockWindowMs } = this.config;
		try {
			// A container left by an earlier executor is never adopted.
			await container.stop();
			await container.start(devices.approverDevice(deviceId), browser);
		} catch {
			await this.lock('failed');
			return false;
		}
		this.requests = new UnlockRequests(devices, deviceId);
		this.expiresAt = this.now() + windowMs;
		this.expiry = setTimeout(() => void this.expire(), windowMs).unref();
		this.phase = 'waiting';
		return true;
	}

	/** Ends the session. True when the browser's latest state was encrypted and saved. */
	async close(): Promise<boolean> {
		if (this.phase !== 'unlocked' && this.phase !== 'waiting') return false;
		await this.lock(this.unlocked() ? 'saved' : 'cancelled');
		return this.reason === 'saved';
	}

	/** Undefined means the request is not about this profile and belongs to private entry. */
	async challenge(proof: VaultProof): Promise<object | undefined> {
		const path = this.waiting()?.begin(proof, this.now());
		if (!path) return undefined;
		const reply = challengeReply.safeParse(await this.ask(paths.challenge, proof));
		if (!reply.success) return this.fail();
		this.waiting()?.issued(reply.data.nonce, path);
		return reply.data;
	}

	/** The container's unlock offer, signed for the phone that pins this executor. */
	async offer(proof: VaultProof): Promise<object | undefined> {
		if (!this.waiting()?.claim(paths.offer, proof)) return undefined;
		const reply = await this.ask(paths.offer, proof);
		const offer = profileOffer(this.config.container.name, reply, this.now());
		if (!offer) return this.fail();
		this.waiting()?.offered(offer.requestId, allowsReopen(this.config.container.name, offer));
		return { offer, signature: this.config.signOffer(proof.deviceId, offer) };
	}

	/** A refusal ends the attempt here. The container has no key yet, so it is only stopped. */
	async submit(proof: VaultProof): Promise<PrivateBrowserDelivery | undefined> {
		if (!this.waiting()?.claim(paths.submit, proof)) return undefined;
		const refused = this.waiting()?.refuses(proof) === true;
		const done = !refused && submitReply.safeParse(await this.ask(paths.submit, proof)).success;
		if (!done || !this.waiting()) {
			await this.lock(refused ? 'refused' : 'failed');
			return refused ? 'refused' : 'unavailable';
		}
		clearTimeout(this.expiry);
		this.phase = 'unlocked';
		return 'completed';
	}

	private waiting(): UnlockRequests | undefined {
		return this.phase === 'waiting' ? this.requests : undefined;
	}

	private ask(path: string, proof: VaultProof): Promise<object | undefined> {
		return exchange(this.config.container, path, proof);
	}

	private async fail(): Promise<never> {
		await this.lock('failed');
		throw new VaultBrokerError(409, 'The browser unlock is no longer available.');
	}

	private async expire(): Promise<void> {
		if (this.phase === 'waiting') await this.lock('expired');
	}

	private async lock(reason: PrivateBrowserLockReason): Promise<void> {
		if (this.phase === 'locked' || this.phase === 'closing') return;
		clearTimeout(this.expiry);
		this.phase = 'closing';
		const saved = await this.config.container.stop().catch(() => false);
		this.reason = reason === 'saved' && !saved ? 'unsaved' : reason;
		this.phase = 'locked';
	}
}

function describe(
	profile: string,
	phase: PrivateBrowserProfilePhase,
	expiresAt: number,
	reason?: PrivateBrowserLockReason
): PrivateBrowserProfileStatus {
	if (phase === 'waiting') return { profile, phase, expiresAt };
	return phase === 'locked' && reason ? { profile, phase, reason } : { profile, phase };
}

export type { ProtectedBrowserContainer } from './PrivateBrowserUnlockService.types';

import {
	HostPairingService,
	RemoteFailure,
	remotePatterns,
	safeEqual,
	toBase64Url,
	viewerCode,
	viewerCommitment,
	viewerNumber,
	type RelayHostFrame
} from '../../../../packages/remote/src/index';
import type { PrivateBrowserRelayDevice } from '../../../repositories/execution-runtimes/PrivateBrowserRelayRepository.types';
import type { WaitingDevice, WaitingViewerConfig } from './WaitingViewer.types';

const codeMs = 120_000;
/** Each new device is one guess at a code that was seen, so guesses are few. */
const maxTries = 10;
const triesMs = 600_000;

/**
 * The one new device that waits for a person to type its code into the iPhone Vault. It may work
 * out that code and nothing else. The newest device takes the place of the one before it.
 */
export class WaitingViewer {
	private readonly pairing: HostPairingService;
	private waiting?: WaitingDevice;
	private timer?: ReturnType<typeof setTimeout>;
	private tries: number[] = [];

	constructor(private readonly config: WaitingViewerConfig) {
		const { hostId, keys } = config.identity;
		this.pairing = new HostPairingService({ hostId, keys });
	}

	/**
	 * Lets a device of a signed-in Hub session reach this computer. That alone shows it nothing. A
	 * device that was approved before proves its key on the channel and needs no new code.
	 */
	async receive(frame: Extract<RelayHostFrame, { type: 'pairing-request' }>): Promise<void> {
		const { pairingId } = frame;
		const { command, devices, name: hostName } = this.config;
		const request = frame.holder ? await this.pairing.receive(frame) : null;
		const known = request && devices.device(request.deviceId);
		if (!request || (!known && !this.mayTry())) {
			this.pairing.deny(pairingId);
			await command({ type: 'pairing-deny', pairingId });
			return;
		}
		const { deviceId } = request;
		const generation = known?.generation ?? 1;
		const grant = { projects: [], agents: false };
		const terms = { hostName, generation, grant, deviceId };
		const approved = await this.pairing.approve(pairingId, terms);
		const { deviceKey, deviceName: name, sealed, challenge } = approved;
		if (!known) await this.wait({ deviceId, deviceKey, name, generation, approvedAt: '' });
		await command({ type: 'pairing-approve', pairingId, deviceId, sealed, challenge });
	}

	device(deviceId: string): PrivateBrowserRelayDevice | undefined {
		return this.waiting?.device.deviceId === deviceId ? this.waiting.device : undefined;
	}

	/** First the device is held to its number, then it gets ours, then it shows its own. Once only. */
	async pair(deviceId: string, input: Record<string, unknown>): Promise<Record<string, unknown>> {
		const waiting = this.waiting;
		if (waiting?.device.deviceId !== deviceId) throw new RemoteFailure('revoked');
		const [field, ...others] = Object.keys(input);
		const value = input[field];
		if (others.length || typeof value !== 'string' || !remotePatterns.challenge.test(value)) {
			throw new RemoteFailure('invalid-message');
		}
		if (field === 'commitment' && !waiting.commitment) {
			waiting.commitment = value;
			return { number: waiting.number };
		}
		if (field !== 'number') throw new RemoteFailure('method-denied');
		await this.reveal(waiting, value);
		return {};
	}

	private async reveal(waiting: WaitingDevice, value: string): Promise<void> {
		const { commitment, number: hostNumber, revealed } = waiting;
		waiting.revealed = true;
		if (revealed || !commitment || !safeEqual(await viewerCommitment(value), commitment)) {
			throw new RemoteFailure('method-denied');
		}
		const hostKey = toBase64Url(this.config.identity.keys.publicKey);
		const { deviceKey } = waiting.device;
		waiting.code = await viewerCode({ hostKey, deviceKey, hostNumber, deviceNumber: value });
	}

	/** The device whose code the person typed. Any other code ends its wait: it must show a new one. */
	async confirm(code: string): Promise<PrivateBrowserRelayDevice | undefined> {
		const { waiting } = this;
		if (!waiting?.code) return undefined;
		if (!safeEqual(waiting.code, code)) {
			await this.leave();
			return undefined;
		}
		this.forget();
		return { ...waiting.device, approvedAt: new Date().toISOString() };
	}

	/** Nobody waits any more. A device that did is sent away. */
	async leave(): Promise<void> {
		const { waiting } = this;
		this.forget();
		if (waiting) await this.config.dismiss(waiting.device.deviceId);
	}

	close(): void {
		this.forget();
		this.pairing.close();
	}

	private async wait(device: PrivateBrowserRelayDevice): Promise<void> {
		await this.leave();
		this.waiting = { device, number: viewerNumber() };
		this.timer = setTimeout(() => void this.leave(), this.config.codeMs ?? codeMs);
		this.timer.unref();
	}

	private forget(): void {
		clearTimeout(this.timer);
		this.waiting = undefined;
	}

	private mayTry(now = Date.now()): boolean {
		this.tries = this.tries.filter((at) => now - at < triesMs);
		if (this.tries.length >= maxTries) return false;
		this.tries.push(now);
		return true;
	}
}

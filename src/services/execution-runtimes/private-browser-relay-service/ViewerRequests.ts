import {
	HostPairingService,
	type HostPairingApproved,
	type RelayHostFrame,
	type RemotePairingRequest
} from '../../../../packages/remote/src/index';
import type { PrivateBrowserRelayConfig } from '../PrivateBrowserRelayService.types';

/** The relay lets only one device wait at a time, so a request nobody confirms must make room. */
const codeMs = 120_000;

/** The device that waits for a person to type its code into the iPhone Vault. */
export class ViewerRequests {
	private readonly pairing: HostPairingService;
	private timer?: ReturnType<typeof setTimeout>;

	constructor(
		private readonly config: Pick<PrivateBrowserRelayConfig, 'identity' | 'name' | 'codeMs'>,
		private readonly refuse: (pairingId: string) => void
	) {
		const { hostId, keys } = config.identity;
		this.pairing = new HostPairingService({ hostId, keys, coded: true });
	}

	/** Only a request that the relay ties to a signed-in Hub session is read. */
	async receive(frame: Extract<RelayHostFrame, { type: 'pairing-request' }>): Promise<void> {
		const { pairingId } = frame;
		if (!frame.holder || !(await this.pairing.receive(frame))) {
			this.refuse(pairingId);
			return;
		}
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			if (this.pairing.deny(pairingId)) this.refuse(pairingId);
		}, this.config.codeMs ?? codeMs);
		this.timer.unref();
	}

	showing(code: string): RemotePairingRequest | null {
		return this.pairing.showing(code);
	}

	/** Seals the approval to the device that showed the code. Its request is spent. */
	approve(
		{ pairingId, deviceId }: RemotePairingRequest,
		generation: number
	): Promise<HostPairingApproved> {
		const grant = { projects: [], agents: false };
		const terms = { hostName: this.config.name, generation, grant, deviceId };
		return this.pairing.approve(pairingId, terms);
	}

	close(): void {
		clearTimeout(this.timer);
		this.pairing.close();
	}
}

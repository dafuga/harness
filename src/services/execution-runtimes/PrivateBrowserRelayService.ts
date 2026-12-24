import { RelayLinkService } from '../../../packages/desktop/src/services/networking-security/remote-host-service/relay-link-service/RelayLinkService';
import type { RelayHostFrame } from '../../../packages/remote/src/index';
import type { PrivateBrowserRelayConfig } from './PrivateBrowserRelayService.types';
import type { RemoteDeviceAddress } from '../../../packages/remote/src/models/networking-security/RemoteRelay.types';
import { RelayViewers } from './private-browser-relay-service/RelayViewers';
import { ViewerRequests } from './private-browser-relay-service/ViewerRequests';

/**
 * The browser's computer at the relay. It only dials out, answers nobody but devices the iPhone
 * Vault let in, and hands each sealed connection to the stream. The relay carries sealed packets.
 */
export class PrivateBrowserRelayService {
	private readonly requests: ViewerRequests;
	private readonly link: RelayLinkService;
	private readonly viewers: RelayViewers;

	constructor(private readonly config: PrivateBrowserRelayConfig) {
		const { identity, origin, open, retryMs } = config;
		const { hostId, credential } = identity;
		this.requests = new ViewerRequests(config, (pairingId) => void this.refuse(pairingId));
		this.viewers = new RelayViewers({
			...config,
			send: (at, packet) => void this.link.send({ type: 'packet', ...address(at), packet }),
			drop: (at, code) => void this.link.send({ type: 'device-drop', ...address(at), code })
		});
		this.link = new RelayLinkService({
			open,
			origin,
			hostId,
			credential,
			retryMs,
			onFrame: (frame) => void this.frame(frame).catch(() => undefined),
			onState: (state) => {
				if (state !== 'online') void this.viewers.endAll();
			},
			onUnlinked: config.unlinked
		});
	}

	get online(): boolean {
		return this.link.state === 'online';
	}

	start(): void {
		this.link.start();
	}

	async close(): Promise<void> {
		this.requests.close();
		const open = this.viewers.endAll();
		this.link.stop();
		await open;
	}

	/** The person typed the code their device shows into the iPhone Vault, and the phone signed it. */
	async approve(code: string): Promise<boolean> {
		const { devices } = this.config;
		const waiting = this.requests.showing(code);
		if (!waiting) return false;
		const { deviceId, pairingId } = waiting;
		const earlier = devices.device(deviceId);
		const generation = (earlier?.generation ?? 0) + 1;
		const approved = await this.requests.approve(waiting, generation);
		const { deviceKey, deviceName, sealed, challenge } = approved;
		const approvedAt = new Date().toISOString();
		await this.viewers.end(deviceId);
		if (!devices.keep({ deviceId, deviceKey, name: deviceName, generation, approvedAt })) {
			await this.refuse(pairingId);
			return false;
		}
		try {
			const approval = { pairingId, deviceId, sealed, challenge };
			await this.link.command({ type: 'pairing-approve', ...approval });
			return true;
		} catch {
			// The relay may still have let it in. Without a record here it sees nothing.
			devices.forget(deviceId);
			return false;
		}
	}

	/** Ends its connection at once. The relay is told now, or when it is next reached. */
	async revoke(deviceId: string): Promise<void> {
		this.config.devices.forget(deviceId);
		await this.viewers.end(deviceId);
		await this.expel(deviceId);
	}

	private async frame(frame: RelayHostFrame): Promise<void> {
		switch (frame.type) {
			case 'ready':
				await Promise.all(
					frame.devices
						.filter(({ deviceId }) => !this.config.devices.device(deviceId))
						.map(({ deviceId }) => this.expel(deviceId))
				);
				break;
			case 'pairing-request':
				await this.requests.receive(frame);
				break;
			case 'packet':
				await this.viewers.packet(frame, frame.packet);
				break;
			case 'device-close':
				await this.viewers.closed(frame);
				break;
			case 'device-revoked':
				this.config.devices.forget(frame.deviceId);
				await this.viewers.end(frame.deviceId);
				break;
			default:
				break;
		}
	}

	private async refuse(pairingId: string): Promise<void> {
		await this.link.command({ type: 'pairing-deny', pairingId }).catch(() => undefined);
	}

	private async expel(deviceId: string): Promise<void> {
		await this.link.command({ type: 'device-revoke', deviceId }).catch(() => undefined);
	}
}

function address({ deviceId, connectionId }: RemoteDeviceAddress): RemoteDeviceAddress {
	return { deviceId, connectionId };
}

import { RelayLinkService } from '../../../packages/desktop/src/services/networking-security/remote-host-service/relay-link-service/RelayLinkService';
import { relayCloseCodes, type RelayHostFrame } from '../../../packages/remote/src/index';
import type { PrivateBrowserRelayConfig } from './PrivateBrowserRelayService.types';
import type { RemoteDeviceAddress } from '../../../packages/remote/src/models/networking-security/RemoteRelay.types';
import { ListFacts } from './private-browser-relay-service/ListFacts';
import { RelayViewers } from './private-browser-relay-service/RelayViewers';
import { WaitingViewer } from './private-browser-relay-service/WaitingViewer';

/**
 * The browser's computer at the relay. It only dials out, answers nobody but devices the iPhone
 * Vault let in, and hands each sealed connection to the stream. The relay carries sealed packets.
 */
export class PrivateBrowserRelayService {
	private readonly waiting: WaitingViewer;
	private readonly link: RelayLinkService;
	private readonly viewers: RelayViewers;
	private readonly list: ListFacts;

	constructor(private readonly config: PrivateBrowserRelayConfig) {
		const { identity, origin, open, retryMs } = config;
		const { hostId, credential } = identity;
		this.waiting = new WaitingViewer({
			...config,
			command: (input) => this.link.command(input),
			dismiss: (deviceId) => this.viewers.leave(deviceId, relayCloseCodes.unauthorized)
		});
		this.viewers = new RelayViewers({
			...config,
			waiting: this.waiting,
			send: (at, packet) => void this.link.send({ type: 'packet', ...address(at), packet }),
			drop: (at, code) => void this.link.send({ type: 'device-drop', ...address(at), code })
		});
		this.list = new ListFacts(config.facts, (input) => this.link.command(input));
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
		this.waiting.close();
		this.list.close();
		const open = this.viewers.endAll();
		this.link.stop();
		await open;
	}

	/** The person typed the code their device shows into the iPhone Vault, and the phone signed it. */
	async approve(code: string): Promise<boolean> {
		const device = await this.waiting.confirm(code);
		if (!device) return false;
		const { deviceId } = device;
		const kept = this.config.devices.keep(device);
		// It connects again, now as an approved device.
		const { replaced, unauthorized } = relayCloseCodes;
		await this.viewers.leave(deviceId, kept ? replaced : unauthorized);
		return kept;
	}

	/** Ends its connection at once. The relay is told now, or when it is next reached. */
	async revoke(deviceId: string): Promise<void> {
		this.config.devices.revoke(deviceId);
		await this.viewers.end(deviceId);
		await this.tell();
	}

	private async frame(frame: RelayHostFrame): Promise<void> {
		switch (frame.type) {
			case 'ready':
				this.list.connected(frame.facts === true);
				await this.tell();
				break;
			case 'pairing-request':
				await this.waiting.receive(frame);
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

	/** The relay ends the Hub session behind a revoked device, so only a person's decision is sent. */
	private async tell(): Promise<void> {
		for (const deviceId of this.config.devices.owed()) {
			const told = this.link.command({ type: 'device-revoke', deviceId });
			await told.then(() => this.config.devices.settle(deviceId)).catch(() => undefined);
		}
	}
}

function address({ deviceId, connectionId }: RemoteDeviceAddress): RemoteDeviceAddress {
	return { deviceId, connectionId };
}

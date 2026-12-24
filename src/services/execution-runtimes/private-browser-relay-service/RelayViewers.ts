import {
	SecureChannelService,
	fromBase64Url,
	relayCloseCodes,
	type SecurePacket
} from '../../../../packages/remote/src/index';
import type { RemoteDeviceAddress } from '../../../../packages/remote/src/models/networking-security/RemoteRelay.types';
import type { PrivateBrowserRelayDevice } from '../../../repositories/execution-runtimes/PrivateBrowserRelayRepository.types';
import { viewerSession } from '../private-browser-stream-service/viewerSession';
import type { RelayViewer, RelayViewersConfig } from './RelayViewers.types';

/**
 * The one live connection of each approved device. A connection reaches the stream only after its
 * packets opened with the key the iPhone approved.
 */
export class RelayViewers {
	private readonly open = new Map<string, RelayViewer>();

	constructor(private readonly config: RelayViewersConfig) {}

	async packet(at: RemoteDeviceAddress, packet: SecurePacket): Promise<void> {
		if (packet.type === 'hello') {
			await this.hello(at, packet);
			return;
		}
		const viewer = this.current(at);
		if (packet.type !== 'sealed' || !viewer?.channel) {
			this.config.drop(at, relayCloseCodes.protocol);
			return;
		}
		const text = await viewer.channel.open(packet).catch(() => undefined);
		if (text === undefined) await this.violation(at);
		else if (text !== null) await viewer.link?.receive(text);
	}

	/** Its control is gone when this settles. The agent stays out until a person returns. */
	async end(deviceId: string): Promise<void> {
		const viewer = this.open.get(deviceId);
		this.open.delete(deviceId);
		viewer?.link?.close();
		await viewer?.link?.ended;
	}

	/** The relay closed this connection. A newer one of the same device stays. */
	async closed(at: RemoteDeviceAddress): Promise<void> {
		if (this.current(at)) await this.end(at.deviceId);
	}

	async endAll(): Promise<void> {
		await Promise.all([...this.open.keys()].map((deviceId) => this.end(deviceId)));
	}

	private async hello(at: RemoteDeviceAddress, packet: SecurePacket): Promise<void> {
		const device = this.config.devices.device(at.deviceId);
		if (!device) {
			this.config.send(at, { type: 'reject', reason: 'unknown-device' });
			this.config.drop(at, relayCloseCodes.unauthorized);
			return;
		}
		const ended = this.end(at.deviceId);
		const viewer: RelayViewer = { connectionId: at.connectionId };
		this.open.set(at.deviceId, viewer);
		await ended;
		const channel = this.channel(device);
		const accept = await channel.answer(packet).catch(() => null);
		if (this.open.get(at.deviceId) !== viewer) return;
		if (!accept) {
			await this.violation(at);
			return;
		}
		viewer.channel = channel;
		viewer.link = this.session(at, device, channel);
		this.config.send(at, accept);
	}

	private channel({ deviceId, deviceKey, generation }: PrivateBrowserRelayDevice) {
		const { hostId, keys } = this.config.identity;
		const peerKey = fromBase64Url(deviceKey);
		const parties = { hostId, deviceId, staticKey: keys, peerKey, generation };
		return new SecureChannelService({ role: 'host', ...parties });
	}

	private session(
		at: RemoteDeviceAddress,
		{ deviceId, name }: PrivateBrowserRelayDevice,
		channel: SecureChannelService
	) {
		const { identity, name: hostName, stream, send } = this.config;
		const host = { id: identity.hostId, name: hostName, platform: process.platform };
		const forward = (sealed: SecurePacket) => {
			if (this.current(at)) send(at, sealed);
		};
		return viewerSession(
			stream,
			{ host, device: { id: deviceId, name } },
			(text) => void channel.seal(text, forward).catch(() => undefined),
			() => void this.violation(at)
		);
	}

	private current(at: RemoteDeviceAddress): RelayViewer | undefined {
		const viewer = this.open.get(at.deviceId);
		return viewer?.connectionId === at.connectionId ? viewer : undefined;
	}

	private async violation(at: RemoteDeviceAddress): Promise<void> {
		this.config.drop(at, relayCloseCodes.protocol);
		await this.closed(at);
	}
}

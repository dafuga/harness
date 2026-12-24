import type { SecureChannelService, SecurePacket } from '../../../../packages/remote/src/index';
import type { RemoteDeviceAddress } from '../../../../packages/remote/src/models/networking-security/RemoteRelay.types';
import type { PrivateBrowserRelayConfig } from '../PrivateBrowserRelayService.types';
import type { WaitingViewer } from './WaitingViewer';
import type { viewerSession } from '../private-browser-stream-service/viewerSession';

/** A live connection. It has no link until its keys were proved. */
export interface RelayViewer {
	readonly connectionId: string;
	channel?: SecureChannelService;
	link?: ReturnType<typeof viewerSession>;
}

export interface RelayViewersConfig extends Pick<
	PrivateBrowserRelayConfig,
	'identity' | 'name' | 'devices' | 'stream'
> {
	/** The device that waits for its code to be confirmed. */
	waiting: Pick<WaitingViewer, 'device' | 'pair'>;
	send(at: RemoteDeviceAddress, packet: SecurePacket): void;
	drop(at: RemoteDeviceAddress, code: number): void;
}

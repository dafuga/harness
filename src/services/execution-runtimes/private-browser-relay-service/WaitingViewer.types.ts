import type { RelayCommandInput } from '../../../../packages/desktop/src/services/networking-security/remote-host-service/relay-link-service/RelayLinkService.types';
import type { PrivateBrowserRelayDevice } from '../../../repositories/execution-runtimes/PrivateBrowserRelayRepository.types';
import type { PrivateBrowserRelayConfig } from '../PrivateBrowserRelayService.types';

export interface WaitingViewerConfig extends Pick<
	PrivateBrowserRelayConfig,
	'identity' | 'name' | 'codeMs' | 'devices'
> {
	command(input: RelayCommandInput): Promise<void>;
	/** Ends its connection. The relay is not told: that would sign its whole Hub session out. */
	dismiss(deviceId: string): Promise<void>;
}

export interface WaitingDevice {
	readonly device: PrivateBrowserRelayDevice;
	/** This computer's own random number. */
	readonly number: string;
	commitment?: string;
	revealed?: boolean;
	code?: string;
}

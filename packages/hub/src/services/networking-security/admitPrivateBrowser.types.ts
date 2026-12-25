import type { DeviceConnectionService, DeviceCredentials } from '../../../../remote/src/index';
import type {
	PrivateBrowserHooks,
	PrivateBrowserPeer
} from '$reports/components/projects-sessions/hub-home/PrivateBrowserViewer.types';

export type { PrivateBrowserHooks, PrivateBrowserPeer };

/** How this device reaches the computer. */
export interface PrivateBrowserWay {
	pair(): Promise<DeviceCredentials>;
	open(credentials: DeviceCredentials): DeviceConnectionService;
	/** Whether this device ever showed this computer's code to a person. */
	shown: { known(): Promise<boolean>; keep(): Promise<void> };
}

import type { DeviceCredentials } from '../../services/networking-security/device-pairing-service/DevicePairingService.types';

export interface ViewerCodeParts {
	hostKey: string;
	deviceKey: string;
	hostNumber: string;
	deviceNumber: string;
}

export type ViewerCodeCredentials = Pick<DeviceCredentials, 'hostKey' | 'keys'>;

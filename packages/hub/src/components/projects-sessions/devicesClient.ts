import type { BrowserApi } from '../../utils/browserApi';
import type { AccountDeviceInventory } from '../../models/accounts-access/HubAuth.types';

export type ReadDevicesResult = AccountDeviceInventory;

export const readDevices = (api: BrowserApi): Promise<ReadDevicesResult> =>
	api.get<ReadDevicesResult>('/api/account/devices');

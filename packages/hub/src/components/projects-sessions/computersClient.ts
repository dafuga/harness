import type { BrowserApi } from '../../utils/browserApi';
import type { RemoteAccountComputer } from '../../../../remote/src/models/networking-security/RemoteControl.types';

export interface ReadComputersResult {
	computers: RemoteAccountComputer[];
}

export const readComputers = (api: BrowserApi): Promise<ReadComputersResult> =>
	api.get<ReadComputersResult>('/api/remote/hosts', { linked: '1' });

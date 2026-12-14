import type { BrowserApi } from '../../utils/browserApi';
import type { ReadComputersResult } from '../../lib/networking-security/remoteHostsData.types';

export const REMOTE_HOSTS_PATH = '/api/remote/hosts' as const;

/** Thin typed browser transport for ReadComputers (GET /api/remote/hosts[?linked=1]). */
export function readComputers(
	api: BrowserApi,
	options?: { linked?: boolean }
): Promise<ReadComputersResult> {
	return api.get<ReadComputersResult>(
		REMOTE_HOSTS_PATH,
		options?.linked ? { linked: '1' } : undefined
	);
}

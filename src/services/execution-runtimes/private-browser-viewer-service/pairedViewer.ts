// @harness-uid u_la3sco43bv
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { admitViewer, viewerToken } from '../container-viewer-gate-service/viewerRequest';
import type { PrivateBrowserViewerConfig } from '../PrivateBrowserViewerService.types';

const noLocalHosts = new Set<string>();

export async function pairedViewer(request: IncomingMessage, config: PrivateBrowserViewerConfig) {
	const { remote, assets, pipe } = config;
	const admission = await admitViewer(
		request,
		{
			remote,
			assets,
			pipes: { pipe },
			hosts: [],
			devices: remote.devices
		},
		noLocalHosts
	);
	if (!admission?.expiresAt) return undefined;
	const { devices, expiresAt } = admission;
	const token = viewerToken(request, true);
	const mode = config.pairedDevice === 'vault' ? 'exclusive' : undefined;
	const access = devices.access(token, mode);
	const matches =
		access.status === 'approved' &&
		token !== undefined &&
		(mode === 'exclusive' ||
			createHash('sha256').update(token).digest('hex') === config.pairedDevice);
	return {
		admission: mode === 'exclusive' ? { ...admission, pairing: 'vault' as const } : admission,
		access,
		matches,
		current: () => {
			try {
				return Date.now() < expiresAt && devices.access(token, mode).status === 'approved';
			} catch {
				return false;
			}
		}
	};
}

import {
	DeviceConnectionService,
	RemoteFailure,
	remotePatterns
} from '../../../../remote/src/index';
import { browserApi } from '../../utils/browserApi';
import {
	browserDeviceKeys,
	keepShownCode,
	knowsShownCode
} from '../../utils/networking-security/browserDeviceKeys';
import { admitPrivateBrowser } from './admitPrivateBrowser';
import type { PrivateBrowserHooks, PrivateBrowserPeer } from './admitPrivateBrowser.types';
import { browserSocket } from './browserSocket';
import { browserClient, pairBrowserComputer } from './pairBrowserComputer';

/** The viewer's own way to the browser's computer, for the account signed in on this page. */
export async function connectPrivateBrowser(
	{ hostId }: { hostId: string },
	hooks: PrivateBrowserHooks
): Promise<PrivateBrowserPeer> {
	if (!remotePatterns.hostId.test(hostId))
		throw new RemoteFailure('failed', 'Computer address is invalid.');
	const api = browserApi();
	const { actor } = await api.get<{ actor: { id: string } | null }>('/api/auth/status');
	if (!actor) throw new RemoteFailure('failed', 'Sign in first.');
	const host = `/api/remote/hosts/${hostId}`;
	const keys = () => browserDeviceKeys(actor.id, hostId);
	const way = {
		pair: () => pairBrowserComputer(api, { host, hostId, signal: hooks.signal, keys }),
		open: (credentials: Awaited<ReturnType<typeof pairBrowserComputer>>) =>
			new DeviceConnectionService({
				credentials,
				client: browserClient,
				open: () => browserSocket(`${host}/connect/${credentials.deviceId}`)
			}),
		shown: {
			known: () => knowsShownCode(actor.id, hostId),
			keep: () => keepShownCode(actor.id, hostId)
		}
	};
	return admitPrivateBrowser(hostId, way, hooks);
}

// @harness-uid u_nh4rdr2k7m
import type { Environment } from '../../../models/development-tooling/Environment.types';
import type { NativeHomeReader } from '../../stores/projects-sessions/nativeHome.svelte.types';
import { phoneTrackerInboxSource } from './phoneTrackerInboxSource';

/**
 * Where an app reads its Home: the Mac app from this Mac, the iPhone from the computer it has
 * reached. A phone asks nothing of a computer before its connection is online.
 */
export function nativeHomeReader(environment: Environment): NativeHomeReader {
	const { trackerHome, bridge, phone, tracker } = environment;
	const { read, ...actions } = homeOperations(trackerHome, bridge);
	return {
		read: async () => {
			if (phone && (await phone.status()).state !== 'online') return null;
			return (await read?.()) ?? null;
		},
		...actions,
		inbox: tracker ? phoneTrackerInboxSource(tracker) : bridge?.trackerInbox
	};
}

function homeOperations(trackerHome: Environment['trackerHome'], bridge: Environment['bridge']) {
	const local = bridge
		? {
				read: bridge.homeSnapshot,
				send: bridge.homeChat,
				startDeviceLogin: bridge.homeDeviceLogin
			}
		: {};
	const reader = trackerHome ?? local;
	return {
		read: reader.read,
		send: reader.send,
		openDeviceLogin: trackerHome?.openDeviceLogin,
		startDeviceLogin: reader.startDeviceLogin ?? local.startDeviceLogin
	};
}

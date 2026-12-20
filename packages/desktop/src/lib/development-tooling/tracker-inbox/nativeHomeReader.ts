// @harness-uid u_nh4rdr2k7m
import type {
	Environment,
	RemoteNativeStatus
} from '../../../models/development-tooling/Environment.types';
import type { NativeHomeReader } from '../../stores/projects-sessions/nativeHome.svelte.types';
import { phoneTrackerInboxSource } from './phoneTrackerInboxSource';

/**
 * Where an app reads its Home: the Mac app from this Mac, the iPhone from the computer it has
 * reached. A phone asks nothing of a computer before its connection is online.
 */
export function nativeHomeReader(environment: Environment): NativeHomeReader {
	const { trackerHome, bridge, phone, tracker } = environment;
	const read = trackerHome?.read ?? bridge?.homeSnapshot;
	return {
		read: async () => {
			if (phone && (await phone.status()).state !== 'online') return null;
			return (await read?.()) ?? null;
		},
		send: trackerHome?.send ?? bridge?.homeChat,
		personalTasks: personalChannel(environment),
		design: bridge?.homeAskDesign,
		inbox: tracker ? phoneTrackerInboxSource(tracker) : bridge?.trackerInbox
	};
}

function personalChannel({ kind, phone, bridge, account, personalTasks }: Environment) {
	if (kind === 'electron') return bridge?.personalTasks;
	if (kind !== 'capacitor' || !phone || !account || !personalTasks) return;
	const identity = async () => {
		const status: RemoteNativeStatus = await phone.status();
		if (
			status.state !== 'online' ||
			!status.methods?.includes('personalTasks') ||
			!status.host?.id ||
			!status.device?.id
		)
			return;
		return JSON.stringify([status.origin, status.host.id, status.device.id]);
	};
	return async (input: Record<string, unknown>) => {
		const unavailable = { version: 1, status: 'unavailable' };
		const before = await identity();
		if (!before) return unavailable;
		const result = await personalTasks(input);
		return before === (await identity()) ? result : unavailable;
	};
}

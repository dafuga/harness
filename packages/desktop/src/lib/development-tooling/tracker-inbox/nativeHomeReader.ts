// @harness-uid u_nh4rdr2k7m
import { parseHomeCosTranscript } from '$reports/lib/projects-sessions/hub-home/homeCosTranscript';
import type { Environment } from '../../../models/development-tooling/Environment.types';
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
			const snapshot = await read?.();
			if (!snapshot?.cosTranscript) return snapshot ?? null;
			const { cosTranscript, ...home } = snapshot;
			const verified = parseHomeCosTranscript(cosTranscript);
			return verified ? { ...home, cosTranscript: verified } : home;
		},
		send: trackerHome?.send ?? bridge?.homeChat,
		inbox: tracker ? phoneTrackerInboxSource(tracker) : bridge?.trackerInbox
	};
}

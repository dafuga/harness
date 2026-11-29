// @harness-uid u_myv4sn5utx
import { TRACKER_GET_URLS } from '$reports/lib/projects-sessions/project-overview/trackerReadTargets';
import { existsSync } from 'node:fs';
import { TrackerTmuxAdapter } from '../../../../../../../src/adapters/projects-sessions/TrackerTmuxAdapter';
import { resolveCosClaudeSession } from '../../../../../../../src/adapters/projects-sessions/tracker-tmux-adapter/resolveCosClaudeSession';
import { readCosClaudeTranscript } from '../../../../../../../src/adapters/projects-sessions/tracker-tmux-adapter/readCosClaudeTranscript';
import { trackerCosTranscript } from '../../../../../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosTranscript';

const primary = 'daniel-primary-mbp';

/** The native host only reads this private conversation on the designated Chief of Staff Mac. */
export function createCosTranscriptReader({
	owner,
	principal
}: {
	owner?: string;
	principal: () => Promise<string | undefined>;
}) {
	const expected = owner?.trim();
	let tmux: TrackerTmuxAdapter | undefined;
	const read = trackerCosTranscript({
		async session(signal) {
			const executable = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux'].find(existsSync);
			if (!executable) return undefined;
			tmux ??= new TrackerTmuxAdapter({ executable, node: primary });
			const panes = await tmux.inventory(signal, /^cos$/);
			return panes.length === 1 ? resolveCosClaudeSession(panes[0], signal) : undefined;
		},
		read: readCosClaudeTranscript
	});
	return async () => {
		if (!expected || (await principal()) !== expected) return undefined;
		const response = await fetch(TRACKER_GET_URLS.status, {
			signal: AbortSignal.timeout(1500),
			redirect: 'error',
			credentials: 'omit'
		});
		const status = response.ok ? await response.json() : null;
		if (status?.node !== primary) return undefined;
		const snapshot = await read();
		return (await principal()) === expected ? snapshot : undefined;
	};
}

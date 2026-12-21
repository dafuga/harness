import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fetchNativeTracker } from '../../../commands/projects-sessions/tracker-command/fetchNativeTracker';
import { selectedTrackerConfig } from '../../../commands/projects-sessions/tracker-command/runNativeTracker';
import type { TrackerNodeConfig } from '../../../services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import type { LandTrackerReporter } from './landPullRequest.types';

const exec = promisify(execFile);

export function createLandTrackerReporter(config?: TrackerNodeConfig): LandTrackerReporter {
	return {
		async postNote(item: string, rawText: string): Promise<boolean> {
			const text = sanitizeTrackerText(rawText);
			const active = config ?? selectedTrackerConfig();
			if (active && typeof active !== 'string' && (await postViaHttp(active, item, text)))
				return true;
			return postViaCli(item, text);
		}
	};
}

async function postViaHttp(
	config: TrackerNodeConfig,
	item: string,
	text: string
): Promise<boolean> {
	try {
		const response = await fetchNativeTracker(
			config,
			{ method: 'POST', path: `/items/${encodeURIComponent(item)}/note`, body: { text } },
			config.node
		);
		return response.ok;
	} catch {
		return false;
	}
}

async function postViaCli(item: string, text: string): Promise<boolean> {
	try {
		await exec('tracker', ['note', item, text], { timeout: 15_000 });
		return true;
	} catch {
		console.error(`Land could not post note to tracker item ${item}: ${text}`);
		return false;
	}
}

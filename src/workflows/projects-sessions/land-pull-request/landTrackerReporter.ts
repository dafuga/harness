import { execFile } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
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
			for (let attempt = 0; attempt < 3; attempt++) {
				if (active && typeof active !== 'string' && (await postViaHttp(active, item, text))) {
					return true;
				}
				if (await postViaCli(item, text)) return true;
				if (attempt < 2) await delay(500 * (attempt + 1));
			}
			console.error(`Land could not post note to tracker item ${item}: ${text}`);
			return false;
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
		return false;
	}
}

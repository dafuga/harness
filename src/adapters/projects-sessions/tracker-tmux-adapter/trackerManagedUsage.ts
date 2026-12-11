// @harness-uid u_2uiucmiztr
import { homedir } from 'node:os';
import { join } from 'node:path';
import { trackerManagedClaudeUsage } from './trackerManagedClaudeUsage';
import { trackerManagedCodexUsage } from './trackerManagedCodexUsage';
import { trackerManagedGeminiUsage } from './trackerManagedGeminiUsage';
import type { TrackerHostLaunchPort } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';

/** Final counters for native macOS runs. Claude and Gemini run under the service user's own home. */
export function trackerManagedUsage(
	directory: string,
	profile: string | undefined,
	transcriptRoots: readonly string[]
): TrackerHostLaunchPort['readUsage'] {
	const codex = trackerManagedCodexUsage(directory, profile, transcriptRoots);
	const claude = trackerManagedClaudeUsage(join(homedir(), '.claude', 'projects'));
	const gemini = trackerManagedGeminiUsage();
	return async (run, signal) => {
		if (run.cli === 'claude') return claude(run, signal);
		if (run.cli === 'gemini') return gemini(run, signal);
		return run.cli === 'codex' && codex ? codex(run, signal) : undefined;
	};
}

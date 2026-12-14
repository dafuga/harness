// @harness-uid u_knjhzgmc42
import { trackerMuseBudgetHold } from '../../../utils/projects-sessions/trackerMuseBudget';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { controlledTrackerExecutable } from '../tracker-host-process-adapter/trackerHostCommand';
import { trackerEmberModel } from '../../../utils/agents-providers/parseTrackerModelSpec';
import {
	trackerHasPrivateMuseKey,
	trackerMuseKeyPath
} from '../../../utils/projects-sessions/trackerMuseKeyPath';
import type { TrackerHostStartRequest } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type {
	TrackerManagedCommand,
	TrackerManagedProfiles
} from './trackerManagedHostLauncher.types';

/** Muse uses the isolated native profile and receives its key only on standard input. */
export function trackerManagedMuseCommand(
	profile: NonNullable<TrackerManagedProfiles['native']>,
	input: TrackerHostStartRequest,
	briefPath: string
): TrackerManagedCommand | undefined {
	const { itemId, selection } = input;
	if (
		selection.model !== trackerEmberModel ||
		selection.intelligence !== 'max' ||
		profile.egress?.items.includes(itemId)
	)
		return undefined;
	const installed = installedMuse();
	if (!installed) return undefined;
	const { muse, keyStdinFile } = installed;
	return {
		home: profile.profile,
		keyStdinFile,
		argv: [
			muse,
			'exec',
			'--provider',
			'meta',
			'--model',
			trackerEmberModel,
			'--reasoning-effort',
			'max',
			'--api-key-stdin',
			'--prompt-file',
			briefPath,
			'--disable-approval',
			'--sandbox-network',
			'enabled',
			'--no-foreign-personal-context',
			'--disable-reminders',
			'--disable-request-user-input'
		]
	};
}

export const trackerMuseSetupHold = 'This host needs native Muse Code and a private Muse key';

export function trackerManagedMuseHold(now: number): string | null {
	return installedMuse() ? trackerMuseBudgetHold(now) : trackerMuseSetupHold;
}

function installedMuse() {
	const account = homedir();
	const keyStdinFile = trackerMuseKeyPath(account);
	try {
		if (!trackerHasPrivateMuseKey(keyStdinFile)) return undefined;
		const muse = controlledTrackerExecutable(join(account, '.local', 'bin', 'muse'));
		return { muse, keyStdinFile };
	} catch {
		return undefined;
	}
}

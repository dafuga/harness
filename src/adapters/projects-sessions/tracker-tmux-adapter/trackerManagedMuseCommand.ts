// @harness-uid u_knjhzgmc42
import { trackerMuseBudgetHold } from '../../../utils/projects-sessions/trackerMuseBudget';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { controlledTrackerExecutable } from '../tracker-host-process-adapter/trackerHostCommand';
import { trackerEmberModel } from '../../../utils/agents-providers/parseTrackerModelSpec';
import {
	trackerHasPrivateMuseKey,
	trackerMuseAuthPath
} from '../../../utils/projects-sessions/trackerMuseKeyPath';
import type { TrackerHostStartRequest } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type {
	TrackerManagedCommand,
	TrackerManagedProfiles
} from './trackerManagedHostLauncher.types';

/** Muse uses the host account login (~/.config/muse/auth.json) with META_API_KEY unset. */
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
	const { muse, home } = installed;
	return {
		home,
		muse: true,
		argv: [
			muse,
			'exec',
			'--provider',
			'meta',
			'--model',
			trackerEmberModel,
			'--reasoning-effort',
			'max',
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
	try {
		if (!trackerHasPrivateMuseKey(trackerMuseAuthPath(account))) return undefined;
		const muse = controlledTrackerExecutable(join(account, '.local', 'bin', 'muse'));
		return { muse, home: account };
	} catch {
		return undefined;
	}
}

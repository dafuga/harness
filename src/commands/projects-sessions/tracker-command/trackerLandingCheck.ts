// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type {
	CheckedReceipt,
	CommonTicket,
	LandingGit,
	LandingPort
} from './trackerLandPull.types';
import type { LandingCheckRunner, LandingOptions } from './trackerLandingRemote.types';

export class CandidateBehindBaseError extends ExpectedCliError {
	constructor() {
		super('The exact candidate is behind the default branch. Rebase the candidate and resubmit.');
	}
}

export async function runLandingCheck(
	_runner: LandingCheckRunner,
	_target: { id: string; head: string; base: string },
	_options?: LandingOptions
): Promise<CheckedReceipt> {
	throw new ExpectedCliError('retired: use harness test units');
}

export async function ensureLandingChecked(
	_common: CommonTicket,
	_target: { id: string; head: string; base: string; factoryChanges: boolean },
	_queue: LandingPort,
	_git: LandingGit
) {
	throw new ExpectedCliError('retired: use harness test units');
}

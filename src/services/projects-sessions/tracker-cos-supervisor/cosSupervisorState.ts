// @harness-uid u_jxb7pgyh3k
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CosSupervisorState } from '../TrackerCosSupervisorService.types';
import type { CosStateLocation } from './cosSupervisorState.types';

const statePath = ({ stateDirectory, session }: CosStateLocation) =>
	join(stateDirectory, `${session}.json`);
const pausePath = ({ stateDirectory, session }: CosStateLocation) =>
	join(stateDirectory, `${session}.pause`);

/** A missing or damaged record only means there is no conversation to resume. */
export function readCosState(location: CosStateLocation): CosSupervisorState {
	try {
		return { failures: 0, retryAt: 0, ...JSON.parse(readFileSync(statePath(location), 'utf8')) };
	} catch {
		return { failures: 0, retryAt: 0 };
	}
}

export function writeCosState(location: CosStateLocation, state: CosSupervisorState): void {
	mkdirSync(location.stateDirectory, { recursive: true, mode: 0o700 });
	const temporary = `${statePath(location)}.${process.pid}.tmp`;
	writeFileSync(temporary, JSON.stringify(state), { mode: 0o600 });
	renameSync(temporary, statePath(location));
}

export const cosPaused = (location: CosStateLocation) => existsSync(pausePath(location));

/** Stop restarting while somebody closes the session on purpose, and start again afterwards. */
export function pauseCos(location: CosStateLocation, paused: boolean): void {
	if (!paused) {
		rmSync(pausePath(location), { force: true });
		return;
	}
	mkdirSync(location.stateDirectory, { recursive: true, mode: 0o700 });
	writeFileSync(pausePath(location), '', { mode: 0o600 });
}

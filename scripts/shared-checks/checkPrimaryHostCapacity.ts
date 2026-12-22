import type { TrackerPlacement } from '../../src/utils/projects-sessions/trackerMachine.types';

/** Parse JSON from `tracker place --json`, rejecting malformed payloads safely. */
export function parseTrackerPlacement(raw: string): TrackerPlacement | undefined {
	try {
		const parsed = JSON.parse(raw) as Partial<TrackerPlacement>;
		if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.ranked)) return undefined;
		return parsed as TrackerPlacement;
	} catch {
		return undefined;
	}
}

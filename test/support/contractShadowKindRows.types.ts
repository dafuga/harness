import type { UnitFilesLookup } from '../../scripts/contract-tester/callRow.types';
import type { FixtureSet } from './contractBrowserFixtures.types';

/** Loose `invoke` data written by hand in a test. */
export type InvokeData = Record<string, unknown>;

/** A row to decide: its name, the verdict it must get, its data, and what the reason must name. */
export type KindCase = [name: string, verdict: string, invoke: InvokeData, reason?: string];

/** The written fixture modules and the unit that owns them. */
export interface KindFixtures extends FixtureSet {
	/** Unit files for the call lane: the fixture unit owns every file but `outside.*`. */
	lookup: UnitFilesLookup;
	/** Repository-relative paths of the owned files. */
	owned: string[];
}

import type { ScenarioManifest } from '../../src/core/development-tooling/unitTypes';

export interface OwnedPrSelection {
	scenarios: ScenarioManifest[];
	selectedTests: Set<string>;
	owners: string[];
	directCallers: string[];
	seamTests: string[];
}

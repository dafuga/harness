export type RuntimeCategory =
	| 'route'
	| 'service'
	| 'component'
	| 'worker'
	| 'native-bridge'
	| 'cli-command'
	| 'factory';

export type OwnerKind = 'thin-shell' | 'factory' | 'catalog-ui' | 'registered-unit' | 'unowned';

export interface RuntimeEntry {
	path: string;
	category: RuntimeCategory;
	ownerKind: OwnerKind;
	owners: string[];
}

export interface RuntimeOwnershipViolations {
	legacyRoutes: string[];
	directServiceCalls: string[];
	uncataloguedComponents: string[];
	duplicateFactories: string[];
	unownedFiles: string[];
}

export interface RuntimeOwnershipSummary {
	totalEntries: number;
	byCategory: Record<RuntimeCategory, number>;
	byOwnerKind: Record<OwnerKind, number>;
	totalViolations: number;
}

export interface RuntimeOwnershipReport {
	entries: RuntimeEntry[];
	violations: RuntimeOwnershipViolations;
	summary: RuntimeOwnershipSummary;
}

export interface RuntimeOwnershipBaseline {
	schemaVersion: 1;
	violations: RuntimeOwnershipViolations;
}

export interface RuntimeOwnershipRatchetResult {
	added: RuntimeOwnershipViolations;
	removed: RuntimeOwnershipViolations;
	hasNewViolations: boolean;
	beforeCount: number;
	afterCount: number;
}

export interface ScanTarget {
	dir: string;
	category: RuntimeCategory;
	extensions: readonly string[];
}

export interface UnitRecord {
	id: string;
	kind: string;
}

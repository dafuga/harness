import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { countViolations, inventoryRuntimeOwnership } from './runtime-ownership-inventory';
import type {
	RuntimeOwnershipBaseline,
	RuntimeOwnershipRatchetResult,
	RuntimeOwnershipViolations
} from './runtime-ownership-inventory.types';

const BASELINE_REL_PATH = 'test/support/fixtures/runtime-ownership-baseline.json';
const VIOLATION_KEYS = [
	'legacyRoutes',
	'directServiceCalls',
	'uncataloguedComponents',
	'duplicateFactories',
	'unownedFiles'
] as const;

function emptyViolations(): RuntimeOwnershipViolations {
	return {
		legacyRoutes: [],
		directServiceCalls: [],
		uncataloguedComponents: [],
		duplicateFactories: [],
		unownedFiles: []
	};
}

function diffList(before: readonly string[], after: readonly string[]) {
	const beforeSet = new Set(before);
	const afterSet = new Set(after);
	return {
		added: after.filter((item) => !beforeSet.has(item)).sort(),
		removed: before.filter((item) => !afterSet.has(item)).sort()
	};
}

export function compareOwnershipRatchet(
	baseline: RuntimeOwnershipBaseline,
	current: RuntimeOwnershipViolations
): RuntimeOwnershipRatchetResult {
	const added = emptyViolations();
	const removed = emptyViolations();
	for (const key of VIOLATION_KEYS) {
		const diff = diffList(baseline.violations[key], current[key]);
		added[key] = diff.added;
		removed[key] = diff.removed;
	}
	return {
		added,
		removed,
		hasNewViolations: countViolations(added) > 0,
		beforeCount: countViolations(baseline.violations),
		afterCount: countViolations(current)
	};
}

function printViolationGroups(label: string, violations: RuntimeOwnershipViolations): void {
	for (const key of VIOLATION_KEYS) {
		const items = violations[key];
		if (items.length === 0) continue;
		console.error(`${label} ${key} (${items.length}):`);
		for (const item of items) console.error(`  - ${item}`);
	}
}

function checkAgainstBaseline(
	baselinePath: string,
	totalEntries: number,
	violations: RuntimeOwnershipViolations
): number {
	if (!existsSync(baselinePath)) {
		if (countViolations(violations) === 0) return 0;
		printViolationGroups('Violation', violations);
		return 1;
	}
	const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as RuntimeOwnershipBaseline;
	const ratchet = compareOwnershipRatchet(baseline, violations);
	if (ratchet.hasNewViolations) {
		printViolationGroups('New violation', ratchet.added);
		return 1;
	}
	const removedCount = countViolations(ratchet.removed);
	console.log(
		`Runtime ownership check passed: ${totalEntries} entries, ${ratchet.afterCount} legacy items (baseline ${ratchet.beforeCount}, ${removedCount} retired).`
	);
	return 0;
}

export function runRuntimeOwnershipCheck(root: string, args: readonly string[] = []): number {
	const report = inventoryRuntimeOwnership(root);
	const baselinePath = join(root, BASELINE_REL_PATH);
	if (args.includes('--json')) {
		console.log(JSON.stringify(report, null, 2));
		return 0;
	}
	if (args.includes('--update-baseline')) {
		const next: RuntimeOwnershipBaseline = { schemaVersion: 1, violations: report.violations };
		writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
		console.log(`Updated ${BASELINE_REL_PATH} (${report.summary.totalViolations} tracked items).`);
		return 0;
	}
	if (args.includes('--report')) {
		console.log(
			`Runtime ownership inventory: ${report.summary.totalEntries} entries, ${report.summary.totalViolations} violations.`
		);
		printViolationGroups('Current', report.violations);
		return 0;
	}
	return checkAgainstBaseline(baselinePath, report.summary.totalEntries, report.violations);
}

if (import.meta.main) {
	process.exitCode = runRuntimeOwnershipCheck(process.cwd(), process.argv.slice(2));
}

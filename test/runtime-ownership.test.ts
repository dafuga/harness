import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import {
	compareOwnershipRatchet,
	runRuntimeOwnershipCheck
} from '../scripts/check-runtime-ownership';
import { inventoryRuntimeOwnership } from '../scripts/runtime-ownership-inventory';
import { withTempDir } from './support/temporary';

function writeFixtureFile(root: string, relativePath: string, content: string): void {
	const fullPath = join(root, relativePath);
	mkdirSync(dirname(fullPath), { recursive: true });
	writeFileSync(fullPath, content, 'utf8');
}

function seedCleanAppFixture(root: string): void {
	// Thin shells across Hub, Mac (Electron), and iPhone (Capacitor Swift)
	writeFixtureFile(root, 'packages/hub/src/routes/+layout.svelte', '<slot />');
	writeFixtureFile(root, 'packages/desktop/src/main/index.ts', 'export const main = true;\n');
	writeFixtureFile(root, 'packages/desktop/src/preload/index.ts', 'export const preload = true;\n');
	writeFixtureFile(
		root,
		'packages/desktop/ios/App/App/AppDelegate.swift',
		'class AppDelegate {}\n'
	);

	// Registered factory
	writeFixtureFile(
		root,
		'designs/factories/TasksFactory/factory.json',
		JSON.stringify({ schemaVersion: 1, name: 'TasksFactory' })
	);

	// Catalogued UI component and owned route across Hub and Desktop
	writeFixtureFile(root, 'packages/hub/src/routes/tasks/+page.svelte', '<main>Tasks</main>\n');
	writeFixtureFile(
		root,
		'packages/reports/src/components/shared-primitives/TaskRow.svelte',
		'<div>Row</div>\n'
	);
	writeFixtureFile(
		root,
		'specification/units/hub.page.tasks.json',
		JSON.stringify({
			id: 'hub.page.tasks',
			kind: 'page',
			status: 'active',
			owns: { source: ['packages/hub/src/routes/tasks/+page.svelte'] }
		})
	);
	writeFixtureFile(
		root,
		'specification/units/reports.component.task-row.json',
		JSON.stringify({
			id: 'reports.component.task-row',
			kind: 'component',
			status: 'active',
			owns: { source: ['packages/reports/src/components/shared-primitives/TaskRow.svelte'] }
		})
	);
}

test('runtime ownership passes with zero orphans across Hub, Mac, and iPhone thin shells, factories, and catalogued UI', async () => {
	await withTempDir('runtime-ownership-clean-', (root) => {
		seedCleanAppFixture(root);
		const report = inventoryRuntimeOwnership(root);
		expect(report.summary.totalViolations).toBe(0);
		expect(report.summary.byOwnerKind['thin-shell']).toBe(4);
		expect(report.summary.byOwnerKind.factory).toBe(1);
		expect(report.summary.byOwnerKind['catalog-ui']).toBe(2);
		expect(runRuntimeOwnershipCheck(root)).toBe(0);
	});
});

test('runtime ownership rejects seeded legacy routes, direct service calls, uncatalogued components, duplicate factories, and unowned files, then passes after removal', async () => {
	await withTempDir('runtime-ownership-seeded-', (root) => {
		seedCleanAppFixture(root);

		const seededPaths = [
			'packages/hub/src/routes/legacy/old-home/+page.svelte',
			'packages/hub/src/components/OrphanWidget.svelte',
			'designs/factories/TasksDuplicate/factory.json',
			'packages/desktop/src/services/orphanHelper.ts',
			'packages/desktop/ios/App/App/OrphanBridge.swift'
		];
		writeFixtureFile(
			root,
			seededPaths[0],
			`<script>import { load } from '../../../services/direct';</script>\n`
		);
		writeFixtureFile(root, seededPaths[1], '<div>Orphan</div>\n');
		writeFixtureFile(
			root,
			seededPaths[2],
			JSON.stringify({ schemaVersion: 1, name: 'TasksFactory' })
		);
		writeFixtureFile(root, seededPaths[3], 'export const x = 1;\n');
		writeFixtureFile(root, seededPaths[4], 'class OrphanBridge {}\n');

		const dirty = inventoryRuntimeOwnership(root);
		expect(dirty.violations.legacyRoutes).toContain(seededPaths[0]);
		expect(dirty.violations.directServiceCalls).toContain(seededPaths[0]);
		expect(dirty.violations.uncataloguedComponents).toContain(seededPaths[1]);
		expect(dirty.violations.duplicateFactories).toEqual([
			'tasksfactory: designs/factories/TasksDuplicate/factory.json, designs/factories/TasksFactory/factory.json'
		]);
		expect(dirty.violations.unownedFiles).toEqual(
			expect.arrayContaining([seededPaths[0], seededPaths[1], seededPaths[3], seededPaths[4]])
		);
		expect(runRuntimeOwnershipCheck(root)).toBe(1);

		for (const rel of seededPaths) rmSync(join(root, rel));
		expect(inventoryRuntimeOwnership(root).summary.totalViolations).toBe(0);
		expect(runRuntimeOwnershipCheck(root)).toBe(0);
	});
});

test('runtime ownership ratchet rejects new violations and allows retiring legacy ones', () => {
	const baseline = {
		schemaVersion: 1 as const,
		violations: {
			legacyRoutes: ['packages/hub/src/routes/old/+page.svelte'],
			directServiceCalls: [],
			uncataloguedComponents: [],
			duplicateFactories: [],
			unownedFiles: ['packages/hub/src/routes/old/+page.svelte']
		}
	};

	const withNew = compareOwnershipRatchet(baseline, {
		...baseline.violations,
		uncataloguedComponents: ['packages/hub/src/components/NewUnowned.svelte']
	});
	expect(withNew.hasNewViolations).toBe(true);
	expect(withNew.added.uncataloguedComponents).toEqual([
		'packages/hub/src/components/NewUnowned.svelte'
	]);

	const afterRetire = compareOwnershipRatchet(baseline, {
		legacyRoutes: [],
		directServiceCalls: [],
		uncataloguedComponents: [],
		duplicateFactories: [],
		unownedFiles: []
	});
	expect(afterRetire.hasNewViolations).toBe(false);
	expect(afterRetire.removed.legacyRoutes).toEqual(['packages/hub/src/routes/old/+page.svelte']);
});

test('runtime ownership passes against the committed repository baseline with zero new violations', () => {
	expect(runRuntimeOwnershipCheck(process.cwd())).toBe(0);
});

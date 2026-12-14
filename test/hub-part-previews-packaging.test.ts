import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	verifyPartPreviewCoverage,
	type PartPreviewManifest
} from '../packages/hub/scripts/collect-part-previews';

test('partPreviewManifest passes packaging gate with receiptSha256 and fails when a required tile has no picture', () => {
	const root = process.cwd();
	const outAssetsDir = join(root, 'packages/hub/static/part-previews');
	const manifest = JSON.parse(
		readFileSync(join(root, 'packages/hub/src/lib/generated/partPreviewManifest.json'), 'utf8')
	) as PartPreviewManifest;

	const requiredCore = [
		'HubHomePage',
		'HubTasksPage',
		'HubRemindersPage',
		'HubAgentsPage',
		'HubScheduledPage',
		'HubVaultPage',
		'HubPlansPage',
		'HubNeedsYouListPage',
		'HubProjectDetailPage',
		'ProjectParts',
		'ProjectPages',
		'ProjectComponents',
		'ProjectFactories',
		'PageHeading',
		'AgentCard',
		'ScheduledCard',
		'AskCard'
	];

	const passRes = verifyPartPreviewCoverage({
		manifest,
		outAssetsDir,
		requiredParts: requiredCore
	});
	expect(passRes.errors).toEqual([]);
	expect(passRes.ok).toBe(true);

	// Factory plan sheets collected alongside pages/components
	const factoryEntries = Object.values(manifest).filter((m) => m.scenario === 'plan-sheet');
	expect(factoryEntries.length).toBeGreaterThanOrEqual(20);

	// Bad case: required page/component tile missing from manifest -> packaging gate MUST fail
	const failMissing = verifyPartPreviewCoverage({
		manifest,
		outAssetsDir,
		requiredParts: [...requiredCore, 'UnbuiltMissingPage']
	});
	expect(failMissing.ok).toBe(false);
	expect(failMissing.errors).toContain('Missing preview for required page/component tile: UnbuiltMissingPage');
});

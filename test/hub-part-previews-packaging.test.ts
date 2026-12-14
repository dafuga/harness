import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { expect, test } from 'vitest';
import {
	verifyPartPreviewCoverage,
	type PartPreviewManifest
} from '../packages/hub/scripts/collect-part-previews';

test('partPreviewManifest passes strict packaging gate (unique, >=2KB, <=40KB, >=2% non-bg) and rejects duplicates/blank/missing', async () => {
	const root = process.cwd();
	const outAssetsDir = join(root, 'packages/hub/static/part-previews');
	const manifest = JSON.parse(
		readFileSync(join(root, 'packages/hub/src/lib/generated/partPreviewManifest.json'), 'utf8')
	) as PartPreviewManifest;

	const requiredCore = [
		'HubPagesShell',
		'PageHeading',
		'HubTasksPage',
		'TaskCard',
		'HubRemindersPage',
		'ReminderCard',
		'HubAgentsPage',
		'AgentCard',
		'HubScheduledPage',
		'ScheduledCard',
		'HubVaultPage',
		'VaultRequestCard',
		'HubPlansPage',
		'PlanCard',
		'HubProjectsPage',
		'ProjectCard',
		'HubProjectDetailPage',
		'HubNeedsYouListPage',
		'AskCard',
		'ProjectParts',
		'ProjectPages',
		'ProjectComponents',
		'ProjectFactories'
	];

	const passRes = await verifyPartPreviewCoverage({
		manifest,
		outAssetsDir,
		requiredParts: requiredCore
	});
	expect(passRes.errors).toEqual([]);
	expect(passRes.ok).toBe(true);

	// Rejected builds must NOT be in the accepted manifest
	expect(manifest['HubTaskDetailPage']).toBeUndefined();
	expect(manifest['ProjectPageDetail']).toBeUndefined();
	expect(manifest['ProjectComponentDetail']).toBeUndefined();

	// Bad case 1: missing required tile
	const failMissing = await verifyPartPreviewCoverage({
		manifest,
		outAssetsDir,
		requiredParts: [...requiredCore, 'UnbuiltMissingPage']
	});
	expect(failMissing.ok).toBe(false);
	expect(failMissing.errors).toContain('Missing preview for required page/component tile: UnbuiltMissingPage');

	// Bad case 2: two parts sharing the same picture sha256
	const dupManifest: PartPreviewManifest = {
		A: manifest['AgentCard'],
		B: manifest['AgentCard']
	};
	const failDup = await verifyPartPreviewCoverage({ manifest: dupManifest, outAssetsDir });
	expect(failDup.ok).toBe(false);
	expect(failDup.errors.some((e) => e.includes('shares duplicate picture sha256'))).toBe(true);

	// Bad case 3: mostly blank (<2% non-bg) or <2 KB thumb fails
	const tmpDir = mkdtempSync(join(tmpdir(), 'preview-gate-'));
	try {
		const blankWebp = await sharp({
			create: { width: 480, height: 360, channels: 4, background: { r: 242, g: 239, b: 227, alpha: 1 } }
		})
			.webp({ quality: 80 })
			.toBuffer();
		writeFileSync(join(tmpDir, 'aaaaaaaaaaaa-thumb.webp'), blankWebp);
		writeFileSync(join(tmpDir, 'aaaaaaaaaaaa-full.webp'), blankWebp);
		const blankGate = await verifyPartPreviewCoverage({
			manifest: {
				BlankCard: {
					scenario: 'populated',
					state: 'populated',
					viewport: 'desktop',
					sha256: 'a'.repeat(64),
					receiptSha256: 'b'.repeat(64),
					thumbUrl: '/part-previews/aaaaaaaaaaaa-thumb.webp',
					fullUrl: '/part-previews/aaaaaaaaaaaa-full.webp'
				}
			},
			outAssetsDir: tmpDir
		});
		expect(blankGate.ok).toBe(false);
		expect(blankGate.errors.some((e) => e.includes('mostly blank') || e.includes('too small'))).toBe(true);
	} finally {
		rmSync(tmpDir, { recursive: true, force: true });
	}
});

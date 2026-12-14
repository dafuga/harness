import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
		'HubHomePage',
		'StatusCard',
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

	// Rule: legacy page-shaped factories are NEVER in the manifest; pages only appear if listed in accepted/*.txt
	const legacyPageShaped = new Set([
		'AgentsFactory', 'HomeFactory', 'HubPagesShellFactory', 'HubProjectsPageFactory',
		'HubRemindersPageFactory', 'HubScheduledPageFactory', 'HubSettingsPageFactory',
		'HubTasksPageFactory', 'NeedsYouAnswerFactory', 'PlansFactory', 'ProjectDetailFactory',
		'RemindersFactory', 'SyncFactory', 'TaskDetailFactory', 'TasksFactory', 'VaultFactory'
	]);
	for (const key of Object.keys(manifest)) {
		expect(legacyPageShaped.has(key) || /^Hub.*Factory$/i.test(key), `Legacy factory ${key} must not be in manifest`).toBe(false);
	}
	const acceptedFiles = ['v11.txt', 'v12.txt', 'v13.txt']
		.map((f) => join(root, 'output/ember/opus/accepted', f))
		.filter((p) => existsSync(p));
	if (acceptedFiles.length > 0) {
		const accepted = new Set<string>();
		for (const f of acceptedFiles) {
			for (const raw of readFileSync(f, 'utf8').split(/\r?\n/)) {
				const name = raw.replace(/#.*$/, '').trim().split(/\s+/)[0];
				if (name) accepted.add(name);
			}
		}
		const pageManifestToAccepted: Record<string, string> = {
			HubTaskDetailPage: 'TaskDetail',
			ProjectPageDetail: 'ProjectPageDetail',
			ProjectComponentDetail: 'ProjectComponentDetail',
			ProjectFactoryDetail: 'ProjectFactoryDetail'
		};
		for (const [manifestKey, acceptedKey] of Object.entries(pageManifestToAccepted)) {
			if (!accepted.has(acceptedKey)) {
				expect(manifest[manifestKey], `Unaccepted part ${manifestKey} must not be in manifest`).toBeUndefined();
			}
		}
	}

	// Accent colour parity: card crop uses the same warm amber/gold Option B accent as the page crop (not blue #1b5a99)
	const countWarmVsBlue = async (thumbUrl: string) => {
		const file = join(root, 'packages/hub/static', thumbUrl);
		const { data } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
		let warm = 0;
		let blue = 0;
		for (let i = 0; i < data.length; i += 4) {
			const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
			if (r > 180 && g > 130 && b < 90 && r - b > 100) warm += 1;
			if (b > 120 && b - r > 50) blue += 1;
		}
		return { warm, blue };
	};
	const agentPageColors = await countWarmVsBlue(manifest['HubAgentsPage'].thumbUrl);
	const agentCardColors = await countWarmVsBlue(manifest['AgentCard'].thumbUrl);
	expect(agentPageColors.warm).toBeGreaterThan(20);
	expect(agentCardColors.warm).toBeGreaterThan(20);
	expect(agentCardColors.blue).toBeLessThan(10);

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

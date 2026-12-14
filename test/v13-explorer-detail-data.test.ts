import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { resolveProofDirForReceipt } from '../packages/hub/scripts/collect-part-previews';
import {
	buildFactoryCardThumbSvg,
	renderFactoryCardThumbWebp
} from '../packages/hub/scripts/collect-part-previews.factory-thumb';
import {
	assertGalleryImageQuality,
	measureDominantColorRatio,
	writeComponentGalleryClips
} from '../packages/hub/scripts/collect-part-previews.gallery';
import { buildRealOperationFactoryCatalog } from '../src/commands/development-tooling/factory-command/v12ExplorerCatalog';
import {
	buildV13FactoryDetails,
	buildV13PartGallery,
	materializeV13FactorySheetPreviews,
	parseComponentContractFromReceipt,
	readV13PartContractFromPin,
	toV13DetailPreview,
	validateV13DetailData
} from '../src/commands/development-tooling/factory-command/v13ExplorerDetailData';
import { parseVerifiedReceipt } from '../src/commands/development-tooling/factory-command/v7PreviewReceipt';

const ROOT = resolve(import.meta.dirname, '..');

describe('v13ExplorerDetailData', () => {
	test('builds real gallery via buildExplorerGallery with readable build label and rawBuildId', async () => {
		const receiptPath = resolve(ROOT, 'output/ember/opus/builds/024557/Agents/run-receipt.json');
		if (!existsSync(receiptPath)) return;
		const contract = readV13PartContractFromPin(ROOT, 'Agents');
		const { gallery } = await buildV13PartGallery({
			receiptPath,
			partName: 'HubAgentsPage',
			buildId: '024557:c9e88308555d',
			releaseLabel: 'v13',
			declaredStates: [...contract.states, { id: 'nonexistent-state', title: 'Nonexistent state' }]
		});
		const populatedDesktop = gallery.find((g) => g.state === 'populated' && g.device === 'desktop');
		expect(populatedDesktop?.missing).toBe(false);
		expect(populatedDesktop?.build).toBe('Build v13');
		expect(populatedDesktop?.caption).toMatch(/^Build v13 · [A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}$/);
		expect(populatedDesktop?.note).toBe(populatedDesktop?.caption);
		expect(populatedDesktop?.rawBuildId).toBe('024557:c9e88308555d');
		expect(populatedDesktop?.capturedAt).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}$/);
		expect((populatedDesktop as { rawCapturedAt?: string })?.rawCapturedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

		const missingSlot = gallery.find((g) => g.state === 'nonexistent-state' && g.device === 'phone');
		expect(missingSlot?.missing).toBe(true);
	});

	test('builds honest ProjectFactoryDetail for all real catalog factories with non-empty step names and passes data gate', () => {
		const manifestPath = resolve(ROOT, 'packages/hub/src/lib/generated/partPreviewManifest.json');
		const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
		const catalog = buildRealOperationFactoryCatalog(ROOT);
		const { details } = buildV13FactoryDetails(ROOT, manifest);
		expect(details.length).toBe(catalog.factories.length);
		expect(details.length).toBeGreaterThanOrEqual(41);
		const readTasks = details.find((d) => d.id === 'ReadTasks');
		expect(readTasks?.steps[0]?.name).toBe('Read tasks');
		expect(readTasks?.steps[0]?.apiRequest).toBe('GET /api/tasks');
		expect(readTasks?.steps[0]?.placement).toBe('server');
		const readTasksLinked = details.find((d) => d.id === 'ReadTasksBoardLinked');
		expect(readTasksLinked?.steps[0]?.apiRequest).toBe('Linked Mac, encrypted · homeTasksBoard');

		// Data gate must be RED on broken data (empty step name / empty type)
		const badErrors = validateV13DetailData({
			factories: [{ id: 'Broken', name: 'Broken', steps: [{ name: '', step: '', apiRequest: '', placement: '' }] }],
			components: [{ id: 'BadComp', title: 'BadComp', inputs: [{ name: 'x', type: '', description: '' }], outputs: [], states: [] }]
		});
		expect(badErrors.length).toBeGreaterThanOrEqual(5);

		// Data gate must be GREEN on every single real factory
		expect(validateV13DetailData({ factories: details })).toEqual([]);
	});

	test('parses real component props (name, type, description or "not described") from receipt .types.ts', () => {
		const shellReceipt = resolve(ROOT, 'output/ember/opus/builds/000005/HubPagesShell/run-receipt.json');
		if (!existsSync(shellReceipt)) return;
		const parsed = parseVerifiedReceipt('HubPagesShell', shellReceipt, '000005', true);
		expect(parsed).not.toBeNull();
		const contract = parseComponentContractFromReceipt(parsed!.files, 'HubPagesShell');
		expect(contract.inputs.length + contract.outputs.length).toBeGreaterThan(0);
		expect(contract.inputs.some((r) => r.name === 'pathname' && r.type.length > 0)).toBe(true);
		expect(validateV13DetailData({ components: [{ id: 'HubPagesShell', title: 'Hub pages shell', ...contract, states: [{ name: 'populated', title: 'Populated' }] }] })).toEqual([]);
	});

	test('prefers proof-artifacts-topleft sidecar only when index.json bundleSha256 matches', () => {
		const dir = mkdtempSync(join(tmpdir(), 'sidecar-proof-'));
		try {
			const resumeDir = join(dir, 'resume-035811');
			mkdirSync(resumeDir, { recursive: true });
			const receiptPath = join(resumeDir, 'receipt.json');
			writeFileSync(receiptPath, '{}');
			const oldDir = join(dir, 'proof-artifacts');
			const sidecarDir = join(dir, 'proof-artifacts-topleft');
			mkdirSync(oldDir, { recursive: true });
			mkdirSync(sidecarDir, { recursive: true });
			writeFileSync(
				join(sidecarDir, 'index.json'),
				JSON.stringify({ bundleSha256: '4d0b25626ec9733fcb4b58745376868da258211a' })
			);
			expect(resolveProofDirForReceipt(receiptPath, '4d0b25626e')).toBe(sidecarDir);
			expect(resolveProofDirForReceipt(receiptPath, 'deadbeef99')).toBe(oldDir);
			expect(resolveProofDirForReceipt(receiptPath)).toBe(oldDir);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('delivers full uncropped plan sheets for factory details and rejects cropped thumbnails in data gate', async () => {
		const manifestPath = resolve(ROOT, 'packages/hub/src/lib/generated/partPreviewManifest.json');
		const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
		const { details } = buildV13FactoryDetails(ROOT, manifest);

		// Gate must be RED on cropped -thumb.webp (page/component/factory) and cropped factory -full.webp
		const croppedErrors = validateV13DetailData({
			pages: [{ id: 'HubHomePage', title: 'Home', preview: { thumbUrl: '/part-previews/abc-thumb.webp', fullUrl: '/part-previews/abc-full.webp' } }],
			components: [{ id: 'AgentCard', title: 'Agent card', preview: { thumbUrl: '/part-previews/def-thumb.webp', fullUrl: '/part-previews/def-full.webp' } }],
			factories: [
				{ id: 'BuildFactory', name: 'Build factory', steps: [], preview: { thumbUrl: '/part-previews/676c6aa01a84-thumb.webp' } },
				{ id: 'PlanFactory', name: 'Plan factory', steps: [], preview: { thumbUrl: '/part-previews/abc-full.webp' } }
			]
		});
		expect(croppedErrors.length).toBeGreaterThanOrEqual(4);

		// Detail helper upgrades page/component preview so thumbUrl === fullUrl (uncropped)
		const upgraded = toV13DetailPreview(manifest.HubHomePage);
		expect(upgraded?.thumbUrl).toBe(manifest.HubHomePage?.fullUrl);
		expect(validateV13DetailData({ pages: [{ id: 'HubHomePage', title: 'Home', preview: upgraded }] })).toEqual([]);

		// All factories with sheet.png deliver uncropped -sheet.webp in preview.thumbUrl & materialize full dimensions
		const buildFactory = details.find((d) => d.id === 'BuildFactory');
		expect(String(buildFactory?.preview?.thumbUrl ?? '')).toMatch(/^\/part-previews\/detail\/[0-9a-f]{12}-sheet\.webp$/);
		const tmpOut = mkdtempSync(join(tmpdir(), 'v13-factory-sheets-'));
		try {
			const res = await materializeV13FactorySheetPreviews(ROOT, details, tmpOut);
			expect(res.verifiedCount).toBeGreaterThanOrEqual(12);
			expect(res.bytesWritten).toBeGreaterThan(0);
			expect(res.bytesWritten).toBeLessThan(1024 * 1024);
			expect(buildFactory?.preview?.width).toBe(390);
			expect(buildFactory?.preview?.height).toBe(1617);
			expect(validateV13DetailData({ factories: details })).toEqual([]);
		} finally {
			rmSync(tmpOut, { recursive: true, force: true });
		}
	});

	test('delivers distinct full per-viewport captures for component/page detail galleries and rejects cropped or duplicated gallery URLs', async () => {
		const manifestPath = resolve(ROOT, 'packages/hub/src/lib/generated/partPreviewManifest.json');
		const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
		const agentPreview = toV13DetailPreview(manifest.AgentCard);
		expect(agentPreview?.thumbUrl).toBe(manifest.AgentCard?.fullUrl);
		expect(String(agentPreview?.thumbUrl ?? '')).not.toMatch(/-thumb\.webp$/);

		// Gate must be RED on cropped -thumb.webp inside gallery AND on duplicated desktop/tablet/phone URLs
		const galleryBad = validateV13DetailData({
			components: [
				{
					id: 'AgentCard',
					title: 'Agent card',
					preview: agentPreview,
					gallery: [
						{ id: 'populated|desktop', state: 'populated', device: 'desktop', missing: false, url: '/part-previews/b1c6cc084a13-thumb.webp' },
						{ id: 'populated|tablet', state: 'populated', device: 'tablet', missing: false, url: '/part-previews/b1c6cc084a13-full.webp' },
						{ id: 'populated|phone', state: 'populated', device: 'phone', missing: false, url: '/part-previews/b1c6cc084a13-full.webp' }
					]
				}
			]
		});
		expect(galleryBad.some((e) => e.includes('cropped thumbnail'))).toBe(true);
		expect(galleryBad.some((e) => e.includes('reuses tablet image'))).toBe(true);

		// Real accepted AgentCard proof-artifacts yield 3 distinct uncropped per-viewport URLs
		const receiptPath = resolve(ROOT, 'output/ember/opus/builds/024557/Agents/run-receipt.json');
		if (!existsSync(receiptPath)) return;
		const { gallery } = await buildV13PartGallery({
			receiptPath,
			partName: 'AgentCard',
			buildId: '024557:c9e88308555d',
			releaseLabel: 'v13',
			declaredStates: [{ id: 'populated', title: 'Populated' }]
		});
		const present = gallery.filter((g) => !g.missing);
		expect(present.map((g) => g.device).sort()).toEqual(['desktop', 'phone', 'tablet']);
		expect(new Set(present.map((g) => g.url)).size).toBe(3);
		expect(
			validateV13DetailData({
				components: [{ id: 'AgentCard', title: 'Agent card', preview: agentPreview, gallery: present }]
			})
		).toEqual([]);
	});

	test('factory list thumbnails draw 4 boxes + remaining count (>5 steps) or all boxes (<=5) at >=11px while full sheets keep full height', async () => {
		const buildJson = JSON.parse(readFileSync(resolve(ROOT, 'designs/factories/BuildFactory/factory.json'), 'utf8'));
		const buildSteps = (buildJson.steps ?? []).map((s: { id: string; kind?: string }) => ({ id: s.id, kind: s.kind }));
		const buildLayout = buildFactoryCardThumbSvg('BuildFactory', buildSteps);
		expect(buildLayout.boxCount).toBe(4);
		expect(buildLayout.remainingCount).toBe(buildSteps.length - 4);
		expect(buildLayout.minFontSizePx).toBeGreaterThanOrEqual(11);
		expect(buildLayout.svg).toContain(`+ ${buildSteps.length - 4} more steps`);
		const fontSizes = [...buildLayout.svg.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)].map((m) => Number(m[1]));
		expect(fontSizes.length).toBeGreaterThan(0);
		expect(Math.min(...fontSizes)).toBeGreaterThanOrEqual(11);

		// <= 5 steps renders complete with zero remaining line
		const fiveSteps = Array.from({ length: 5 }, (_, i) => ({ id: `step-${i + 1}`, kind: 'code' }));
		const fiveLayout = buildFactoryCardThumbSvg('SmallFactory', fiveSteps);
		expect(fiveLayout.boxCount).toBe(5);
		expect(fiveLayout.remainingCount).toBe(0);
		expect(fiveLayout.svg).not.toContain('more step');

		const buildSheet = readFileSync(resolve(ROOT, 'designs/factories/BuildFactory/sheet.png'));
		const srcMeta = await sharp(buildSheet).metadata();
		const sampleFull = readFileSync(resolve(ROOT, 'packages/hub/static/part-previews/sample-factory-full.webp'));
		const sampleThumb = readFileSync(resolve(ROOT, 'packages/hub/static/part-previews/sample-factory-thumb.webp'));
		const fullMeta = await sharp(sampleFull).metadata();
		const thumbMeta = await sharp(sampleThumb).metadata();
		expect(fullMeta.width).toBe(srcMeta.width);
		expect(fullMeta.height).toBe(srcMeta.height);
		expect(thumbMeta.width).toBe(480);
		expect(thumbMeta.height).toBe(360);
		const { webp: expectedThumb } = await renderFactoryCardThumbWebp('BuildFactory', buildSteps);
		expect(sampleThumb.equals(expectedThumb)).toBe(true);

		const manifest = JSON.parse(
			readFileSync(resolve(ROOT, 'packages/hub/src/lib/generated/partPreviewManifest.json'), 'utf8')
		) as Record<string, { scenario: string; thumbUrl: string; fullUrl: string }>;
		for (const [part, entry] of Object.entries(manifest)) {
			const tPath = resolve(ROOT, 'packages/hub/static', entry.thumbUrl.replace(/^\/+/, ''));
			const fPath = resolve(ROOT, 'packages/hub/static', entry.fullUrl.replace(/^\/+/, ''));
			expect(existsSync(tPath)).toBe(true);
			expect(existsSync(fPath)).toBe(true);
			const tm = await sharp(tPath).metadata();
			expect(tm.width).toBe(480);
			expect(tm.height).toBe(360);
			if (entry.scenario === 'plan-sheet') {
				const sheetPath = resolve(ROOT, 'designs/factories', part, 'sheet.png');
				const sm = await sharp(sheetPath).metadata();
				const fm = await sharp(fPath).metadata();
				expect(fm.width).toBe(sm.width);
				expect(fm.height).toBe(sm.height);
			}
		}
	});

	test('gallery quality check rejects blank/single-color images and empty visible text, and pads component clips to 4:3', async () => {
		const blankPng = await sharp({
			create: { width: 400, height: 300, channels: 3, background: { r: 242, g: 239, b: 227 } }
		})
			.png()
			.toBuffer();
		expect(await measureDominantColorRatio(blankPng)).toBeGreaterThanOrEqual(0.95);
		await expect(assertGalleryImageQuality('BlankCard:desktop', blankPng, 'Title')).rejects.toThrow(/nearly blank/);

		// Build a non-blank synthetic component card image (square 400x400 with distinct colored bands)
		const cardSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">
			<rect width="400" height="400" fill="#f2efe3"/>
			<rect x="20" y="20" width="360" height="360" rx="16" fill="#ffffff" stroke="#e4b23c" stroke-width="4"/>
			<rect x="20" y="20" width="360" height="90" rx="16" fill="#fae6b1"/>
			<rect x="44" y="290" width="160" height="52" rx="26" fill="#f4c430"/>
			<text x="44" y="240" font-size="28" fill="#0d1a26">Review build plan</text>
		</svg>`;
		const cardPng = await sharp(Buffer.from(cardSvg)).png().toBuffer();
		const q = await assertGalleryImageQuality('AgentCard:desktop', cardPng, 'Sam Example Review build plan');
		expect(q.dominantRatio).toBeLessThan(0.95);
		await expect(assertGalleryImageQuality('AgentCard:desktop', cardPng, '   ')).rejects.toThrow(/no visible title\/text/);

		const tmpGallery = mkdtempSync(join(tmpdir(), 'v13-gallery-clip-'));
		try {
			const agentClips = await writeComponentGalleryClips(
				'AgentCard',
				{ desktop: cardPng, tablet: cardPng, phone: cardPng },
				tmpGallery,
				'/part-previews/gallery',
				'Sam Example Review build plan'
			);
			expect(agentClips.desktop && agentClips.tablet && agentClips.phone).toBeTruthy();
			const deskFile = join(tmpGallery, agentClips.desktop!.split('/').pop()!);
			const deskMeta = await sharp(deskFile).metadata();
			expect(deskMeta.width).toBe(800);
			expect(deskMeta.height).toBe(600);

			const { gallery } = await buildV13PartGallery({
				receiptPath: resolve(ROOT, 'output/ember/opus/builds/024557/Agents/run-receipt.json'),
				partName: 'AgentCard',
				buildId: '024557:c9e8830855',
				releaseLabel: 'v13',
				declaredStates: [{ id: 'populated', title: 'Populated' }],
				componentGalleryClips: agentClips
			});
			const present = gallery.filter((g) => !g.missing);
			expect(present.map((g) => g.url)).toEqual([agentClips.desktop, agentClips.tablet, agentClips.phone]);
		} finally {
			rmSync(tmpGallery, { recursive: true, force: true });
		}
	});
});

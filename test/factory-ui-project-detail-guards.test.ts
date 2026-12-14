import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import sharp from 'sharp';
import { collectPartPreviews } from '../packages/hub/scripts/collect-part-previews';
import {
	captureUiPart,
	saveUiPart
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import { withTempDir } from './support/temporary';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import { uiPartMount } from '../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount';
import { computeVisualFixtureSha256 } from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';
import { pageRoot } from '../src/commands/development-tooling/factory-command/factoryUiPageSlot';
import { propShapesPromptSection } from '../src/commands/development-tooling/factory-command/uiWiringPropShapes';
import { checkStateFixturePropTypes } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ORIGIN = 'https://candidate.invalid';
let browser: Browser;

beforeAll(async () => {
	const chromium = await loadChromium(process.cwd());
	browser = await chromium.launch({ chromiumSandbox: true });
}, 30_000);

afterAll(async () => {
	await browser?.close();
});

const pagePath = 'packages/reports/src/built/pages/HubProjectDetailPage.svelte';
const projectDetailPlan = {
	version: 1 as const,
	target: 'HubProjectDetailPage',
	kind: 'page' as const,
	model: 'muse-ember-1.1:medium',
	inventory: [],
	bindings: [
		{
			kind: 'field' as const,
			selector: '.hx-detail-card',
			label: 'Project',
			component: pagePath,
			prop: 'project',
			factory: 'ReadProject',
			step: 'read-project',
			port: 'project',
			apiRequest: 'GET /api/projects/:projectId',
			module: 'output/built-factories/ReadProject/steps/read-project/read-project.ts',
			moduleSha256: null,
			definitionSha256: null
		}
	],
	states: [
		{
			name: 'populated',
			when: 'loaded',
			shows: 'project details',
			fixtureProps: {
				[pagePath]: {
					project: {
						id: 'proj-1',
						name: 'Harness',
						sourceRepository: 'https://github.com/acme/harness-reports',
						collaborationCommit: 'abc1234567890'
					}
				}
			}
		},
		{
			name: 'empty',
			when: 'missing',
			shows: 'empty notice',
			fixtureProps: {
				[pagePath]: { project: null }
			}
		}
	],
	components: [],
	issues: []
};

test('ProjectDetail 013932 null prop: prompt contract emits | null, code-part and mount check reject non-nullable with state/prop/expected/received', async () => {
	const shapes = propShapesPromptSection(projectDetailPlan as never);
	expect(shapes).toContain('| null');

	// Bad case 1: inline non-nullable type in code-part
	const inlineBad = `<script lang="ts">let { project }: { project: { name: string } } = $props();</script><main data-part="HubProjectDetailPage">{project?.name}</main>`;
	const issues1: string[] = [];
	checkStateFixturePropTypes(inlineBad, pagePath, projectDetailPlan as never, issues1);
	expect(issues1).toHaveLength(1);
	expect(issues1[0]).toContain('state="empty"');
	expect(issues1[0]).toContain('prop="project"');
	expect(issues1[0]).toContain('expected="{ name: string }"');
	expect(issues1[0]).toContain('received="null"');

	// Bad case 2: imported non-nullable .types interface without = null default is rejected
	const importedBad = `<script lang="ts">import type { HubProjectDetailPageProps } from './HubProjectDetailPage.types'; let { project }: HubProjectDetailPageProps = $props();</script><main data-part="HubProjectDetailPage"></main>`;
	const issues2: string[] = [];
	checkStateFixturePropTypes(importedBad, pagePath, projectDetailPlan as never, issues2);
	expect(issues2).toHaveLength(1);
	expect(issues2[0]).toContain('state="empty"');
	expect(issues2[0]).toContain('prop="project"');
	expect(issues2[0]).toContain('received="null"');

	// Good case 2 (8894f6a09c7): imported nullable .types interface with = null default passes
	const importedNullableGood = `<script lang="ts">import type { HubProjectDetailPageProps } from './HubProjectDetailPage.types'; let { project = null }: HubProjectDetailPageProps = $props();</script><main data-part="HubProjectDetailPage"></main>`;
	const issues2Good: string[] = [];
	checkStateFixturePropTypes(importedNullableGood, pagePath, projectDetailPlan as never, issues2Good);
	expect(issues2Good).toEqual([]);

	// Good case: inline nullable type passes
	const inlineGood = `<script lang="ts">let { project = null }: { project?: { name: string } | null } = $props();</script><main data-part="HubProjectDetailPage">{project?.name}</main>`;
	const issues3: string[] = [];
	checkStateFixturePropTypes(inlineGood, pagePath, projectDetailPlan as never, issues3);
	expect(issues3).toEqual([]);

	// Runtime uiPartMount also names state, prop, expected, received
	const planSha256 = 'a'.repeat(64);
	const bound = {
		part: 'HubProjectDetailPage',
		target: pagePath,
		state: 'empty',
		planSha256,
		props: { project: null },
		designBindingSha256: 'b'.repeat(64)
	};
	await expect(
		uiPartMount(
			{
				part: 'HubProjectDetailPage',
				target: pagePath,
				planSha256,
				state: 'empty',
				visualFixture: { ...bound, visualFixtureSha256: computeVisualFixtureSha256(bound) }
			},
			pagePath,
			inlineBad,
			true,
			[{ name: 'project', type: '{ name: string }', optional: false }]
		)
	).rejects.toThrow(/state="empty".*prop="project".*expected="\{ name: string \}".*received="null"/);
});

test('ProjectDetail 013932 round 2 bad case: Range.getClientRects catches 0-width dd (margin-left:40px) wrapping 1 letter/line and overlapping Commit at all 3 viewports', async () => {
	const badHtml = `<!doctype html><html><head><style>
		body { margin: 0; font-family: system-ui, sans-serif; font-size: 16px; }
		main { display: flex; flex-direction: column; gap: 24px; padding: 0; margin: 0; }
		h1 { margin: 0; font-size: 36px; }
		.hx-detail-list { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; width: 320px; }
		.hx-detail-row { display: grid; grid-template-columns: 1fr; }
		/* Browser default dd margin-left: 40px collapses dd box width to <= 0 in narrow column */
		dd { overflow-wrap: anywhere; width: 0; margin-left: 40px; }
	</style></head><body>
		<main data-part="HubProjectDetailPage">
			<h1>Harness</h1>
			<dl class="hx-detail-list">
				<div class="hx-detail-row">
					<dt>Repository</dt>
					<dd>https://github.com/acme/harness-reports</dd>
				</div>
				<div class="hx-detail-row">
					<dt>Commit</dt>
					<dd>abc1234567890</dd>
				</div>
			</dl>
		</main>
	</body></html>`;

	const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
	await context.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.origin === ORIGIN && url.pathname === '/') {
			return route.fulfill({ contentType: 'text/html; charset=utf-8', body: badHtml });
		}
		return route.abort();
	});
	const page = await context.newPage();
	try {
		for (const [width, height] of [
			[1440, 900],
			[768, 1024],
			[390, 844]
		] as const) {
			await page.setViewportSize({ width, height });
			await page.goto(ORIGIN + '/', { waitUntil: 'load' });
			const snap = await collectRenderedDomSnapshot(page, 'HubProjectDetailPage', false);
			const issues = auditRenderedDomIssues(snap, {
				expectedSections: [],
				componentKind: 'page',
				state: 'populated'
			});
			expect(
				issues.some((i) => i.includes('Text wrapped in too-narrow box') || i.includes('Overlapping text'))
			).toBe(true);
		}
	} finally {
		await context.close();
	}
});

test('Scheduled 014319 phone bad case: Range.getClientRects catches text painted past card right edge', async () => {
	const html = `<!doctype html><html><head><style>
		body { margin: 0; font-family: system-ui, sans-serif; font-size: 16px; }
		main { display: flex; flex-direction: column; gap: 24px; padding: 0; margin: 0; }
		h1 { margin: 0; font-size: 32px; }
		article.hx-card { width: 150px; padding: 12px; border: 1px solid #ccc; box-sizing: border-box; }
		.meta { white-space: nowrap; }
	</style></head><body>
		<main data-part="HubScheduledPage">
			<h1>Scheduled</h1>
			<article class="hx-card">
				<h2>Morning check</h2>
				<div class="meta">Today 09:00 · Example Mac</div>
			</article>
		</main>
	</body></html>`;
	const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
	await context.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.origin === ORIGIN && url.pathname === '/') {
			return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
		}
		return route.abort();
	});
	const page = await context.newPage();
	try {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(ORIGIN + '/', { waitUntil: 'load' });
		const snap = await collectRenderedDomSnapshot(page, 'HubScheduledPage', false);
		const issues = auditRenderedDomIssues(snap, {
			expectedSections: [],
			componentKind: 'page',
			state: 'populated'
		});
		expect(issues.some((i) => i.includes('overflow/clip outside card'))).toBe(true);
	} finally {
		await context.close();
	}
});

test('Explorer and src/pages Hub pages get pageRoot/Hub stylesheet and missing stylesheet fails hard check (ProjectPages, ProjectParts, ProjectComponents, NeedsYouList)', async () => {
	expect(pageRoot('ProjectPages', 'src/pages/ProjectPages.svelte')).toBe('ProjectPages');
	expect(pageRoot('ProjectParts', 'src/pages/ProjectParts.svelte')).toBe('ProjectParts');
	expect(pageRoot('ProjectComponents', 'src/pages/ProjectComponents.svelte')).toBe('ProjectComponents');
	expect(pageRoot('HubNeedsYouListPage', 'src/pages/HubNeedsYouListPage.svelte')).toBe('NeedsYouList');

	const unstyledHtml = `<!doctype html><html><head><style>
		main { background: var(--hx-color-background); color: var(--hx-color-text); font-family: Times; }
		.card { background: var(--hx-color-surface-card); }
	</style></head><body>
		<main data-part="HubNeedsYouListPage">
			<h1>Needs you</h1>
			<article class="card"><h2>Approve deploy</h2></article>
		</main>
	</body></html>`;
	const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
	await context.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.origin === ORIGIN && url.pathname === '/') {
			return route.fulfill({ contentType: 'text/html; charset=utf-8', body: unstyledHtml });
		}
		return route.abort();
	});
	const page = await context.newPage();
	try {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(ORIGIN + '/', { waitUntil: 'load' });
		const snap = await collectRenderedDomSnapshot(page, 'HubNeedsYouListPage', false);
		const issues = auditRenderedDomIssues(snap, {
			expectedSections: [],
			componentKind: 'page',
			state: 'populated'
		});
		expect(issues.some((i) => i.includes('Missing Hub app stylesheet'))).toBe(true);
		expect(issues.some((i) => i.includes('unresolved design tokens'))).toBe(true);
	} finally {
		await context.close();
	}
});

test('ProjectComponents 015740 broken image bad case: fails when populated <img> has naturalWidth === 0 and passes when loaded', async () => {
	const brokenHtml = `<!doctype html><html><head><style>
		body { margin: 0; font-family: system-ui, sans-serif; }
		main { display: flex; flex-direction: column; gap: 24px; padding: 0; margin: 0; }
		h1 { margin: 0; }
		img { width: 200px; height: 120px; display: block; }
	</style></head><body>
		<main data-part="ProjectComponents">
			<h1>Components</h1>
			<article class="hx-card"><h2>PageHeading</h2><img src="/missing-preview.webp" alt="PageHeading preview" /></article>
		</main>
	</body></html>`;
	const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
	await context.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.origin === ORIGIN && url.pathname === '/') {
			return route.fulfill({ contentType: 'text/html; charset=utf-8', body: brokenHtml });
		}
		return route.abort();
	});
	const page = await context.newPage();
	try {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(ORIGIN + '/', { waitUntil: 'load' });
		const snap = await collectRenderedDomSnapshot(page, 'ProjectComponents', false);
		const issues = auditRenderedDomIssues(snap, {
			expectedSections: [],
			componentKind: 'page',
			state: 'populated'
		});
		expect(issues.some((i) => i.includes('Broken or unloaded image') && i.includes('naturalWidth=0'))).toBe(true);
	} finally {
		await context.close();
	}
});

test('collectPartPreviews emits content-hashed thumb+full WebP assets for pages, components, and operation factories while skipping legacy page factories', async () => {
	await withTempDir('part-previews-test-', async (root) => {
		const buildsDir = join(root, 'builds');
		const passRun = join(buildsDir, '010000', 'Tasks');
		mkdirSync(join(passRun, 'proof-artifacts', 'HubTasksPage', 'populated'), { recursive: true });
		mkdirSync(join(passRun, 'proof-artifacts', 'PageHeading', 'populated'), { recursive: true });
		mkdirSync(join(passRun, 'proof-artifacts', 'TasksFactory', 'populated'), { recursive: true });
		const bundleJson = JSON.stringify({
			files: [{ path: 'packages/reports/src/built/pages/HubTasksPage.svelte', content: '<main>Tasks</main>' }]
		});
		const codeSha256 = createHash('sha256').update(bundleJson).digest('hex');
		writeFileSync(
			join(passRun, 'run-receipt.json'),
			JSON.stringify({
				status: 'passed',
				actions: [{ action: 'module-tests:invoke', request: { part: bundleJson } }]
			})
		);
		mkdirSync(join(passRun, 'sub-factories', 'TestFactory', 'live'), { recursive: true });
		writeFileSync(
			join(passRun, 'sub-factories', 'TestFactory', 'live', 'run-receipt.json'),
			JSON.stringify({
				status: 'passed',
				steps: [{ id: 'verify-ui-part', status: 'passed', output: { codeSha256 } }]
			})
		);
		const png = await sharp({
			create: { width: 640, height: 400, channels: 3, background: { r: 242, g: 239, b: 227 } }
		})
			.png()
			.toBuffer();
		writeFileSync(join(passRun, 'proof-artifacts', 'HubTasksPage', 'populated', 'desktop.png'), png);
		writeFileSync(join(passRun, 'proof-artifacts', 'PageHeading', 'populated', 'desktop.png'), png);
		writeFileSync(join(passRun, 'proof-artifacts', 'TasksFactory', 'populated', 'desktop.png'), png);

		// Real operation factory gets a plan-sheet preview; legacy *PageFactory is skipped
		mkdirSync(join(root, 'designs', 'factories', 'ReadTasks'), { recursive: true });
		writeFileSync(join(root, 'designs', 'factories', 'ReadTasks', 'factory.json'), JSON.stringify({ name: 'ReadTasks' }));
		writeFileSync(join(root, 'designs', 'factories', 'ReadTasks', 'sheet.png'), png);
		mkdirSync(join(root, 'designs', 'factories', 'HubTasksPageFactory'), { recursive: true });
		writeFileSync(join(root, 'designs', 'factories', 'HubTasksPageFactory', 'sheet.png'), png);

		writeFileSync(join(root, 'accepted.txt'), 'Tasks 010000\n');
		const outAssetsDir = join(root, 'static', 'part-previews');
		const outManifestPath = join(root, 'generated', 'partPreviewManifest.json');
		const manifest = await collectPartPreviews({
			root,
			buildsDir,
			outAssetsDir,
			outManifestPath,
			acceptedLists: ['accepted.txt']
		});

		expect(Object.keys(manifest).sort()).toEqual(['HubTasksPage', 'PageHeading', 'ReadTasks']);
		for (const key of ['HubTasksPage', 'PageHeading', 'ReadTasks']) {
			expect(manifest[key].thumbUrl).toMatch(/^\/part-previews\/[a-f0-9]{12}-thumb\.webp$/);
			expect(manifest[key].fullUrl).toMatch(/^\/part-previews\/[a-f0-9]{12}-full\.webp$/);
			expect(existsSync(join(outAssetsDir, manifest[key].thumbUrl.split('/').at(-1)!))).toBe(true);
			expect(existsSync(join(outAssetsDir, manifest[key].fullUrl.split('/').at(-1)!))).toBe(true);
		}
		expect(manifest.TasksFactory).toBeUndefined();
		expect(manifest.HubTasksPageFactory).toBeUndefined();
		expect(existsSync(outManifestPath)).toBe(true);
	});
});

test('captureUiPart + saveUiPart capture and persist full-page screenshots alongside viewport shots', async () => {
	await withTempDir('full-page-shots-', async (outDir) => {
		const tallHtml = `<!doctype html><html><head><style>
			body { margin: 0; font-family: system-ui, sans-serif; }
			main { display: flex; flex-direction: column; gap: 24px; padding: 0; margin: 0; }
			h1 { margin: 0; }
			.below-fold { height: 1400px; background: #fafcfe; border: 1px solid #cfd6e0; }
		</style></head><body>
			<main data-part="HubTallPage">
				<h1>Tall Page</h1>
				<section class="below-fold"><p>Content extending well below the fold.</p></section>
			</main>
		</body></html>`;
		const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
		await context.route('**/*', (route) => {
			const url = new URL(route.request().url());
			if (url.origin === ORIGIN && url.pathname === '/') {
				return route.fulfill({ contentType: 'text/html; charset=utf-8', body: tallHtml });
			}
			return route.abort();
		});
		const page = await context.newPage();
		try {
			const shots = await captureUiPart(page, 'HubTallPage', false, undefined, 'populated');
			expect(shots).toHaveLength(3);
			for (const s of shots) {
				expect(s.fullPage).toBeDefined();
				expect(s.fullPage!.height).toBeGreaterThan(s.height);
				expect(createHash('sha256').update(s.fullPage!.bytes).digest('hex')).toBe(s.fullPage!.sha256);
			}
			const saved = saveUiPart(outDir, shots, {
				part: 'HubTallPage',
				target: 'packages/reports/src/built/pages/HubTallPage.svelte',
				state: 'populated'
			});
			for (const entry of saved) {
				const rec = entry as Record<string, unknown>;
				expect(typeof rec.fullPagePath).toBe('string');
				expect(String(rec.fullPagePath)).toMatch(/-full\.png$/);
				expect(existsSync(String(rec.fullPagePath))).toBe(true);
				expect(Number(rec.fullPageHeight)).toBeGreaterThan(Number(rec.height));
			}
		} finally {
			await context.close();
		}
	});
});

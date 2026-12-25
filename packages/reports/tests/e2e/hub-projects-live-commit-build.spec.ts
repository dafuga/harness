import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR =
	process.env.PROJECTS_LIVE_COMMIT_BUILD_SHOTS_DIR ?? 'test-results/projects-live-commit-build';
const VIEWPORTS = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'phone', width: 390, height: 844 }
] as const;

const SHA_MAIN = '507a93e1234567890abcdef1234567890abcdef1';
const SHA_BRANCH = '23e1b991234567890abcdef1234567890abcdef2';

const BUILT_FIXTURE = {
	project: 'harness',
	commit: SHA_MAIN,
	branch: 'main',
	totalParts: 122,
	builtParts: 58,
	connectedParts: 58,
	notConnectedParts: 0,
	percentBuilt: 47,
	matchPercent: 76,
	comparisonStatus: 'compared',
	comparisonNote: null,
	parts: [
		{
			id: 'TasksPage',
			kind: 'page',
			group: 'pages',
			status: 'built-differs',
			connected: true,
			connectionNote: null,
			build: { version: '4.32.0', commit: SHA_MAIN, branch: 'main', pr: null, recordedAt: 'today' },
			matchPercent: 65,
			comparisonStatus: 'compared',
			comparisonNote: null,
			percentBuilt: 61,
			builtParts: 17,
			totalParts: 28,
			stillToBuild: [{ id: 'QuotaFactory', kind: 'factory', status: 'not-built' }]
		},
		{
			id: 'ProjectsPage',
			kind: 'page',
			group: 'pages',
			status: 'built-matching',
			connected: true,
			connectionNote: null,
			build: { version: '4.32.0', commit: SHA_MAIN, branch: 'main', pr: null, recordedAt: 'today' },
			matchPercent: 95,
			comparisonStatus: 'compared',
			comparisonNote: null,
			percentBuilt: 100,
			builtParts: 4,
			totalParts: 4,
			stillToBuild: []
		}
	]
};

function historyFixture(part: string) {
	const onBranch = part === 'TasksPage';
	const sha = onBranch ? SHA_BRANCH : SHA_MAIN;
	return {
		part,
		files: [`packages/hub/src/built/pages/${part}.svelte`],
		currentCommit: sha,
		state: onBranch ? 'branch' : 'latest',
		behindMain: onBranch ? null : 0,
		branch: onBranch ? 'hub/task-card-computer' : 'main',
		pr: onBranch ? 1612 : null,
		commits: [
			{
				sha,
				shortSha: sha.slice(0, 7),
				message: onBranch ? 'Visible focus ring on buttons' : 'Wire live build status',
				author: 'Test Author',
				time: 'today 08:40',
				branch: onBranch ? 'hub/task-card-computer' : 'main',
				isMain: !onBranch,
				pr: onBranch ? 1612 : null,
				tests: null
			}
		],
		nearestOnMain: null,
		note: null
	};
}

const ENTRY_ID = '/@projects-live-commit-build-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Live Projects Commit and Build</title></head><body><div id="app"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function previewPlugin(): Plugin {
	return {
		name: 'projects-live-commit-build-entry',
		resolveId(id) {
			if (id === ENTRY_ID) return `\0${ENTRY_ID}`;
			return null;
		},
		load(id) {
			if (id === `\0${ENTRY_ID}`) {
				return `import { mount } from 'svelte';
import ProjectsPage from '/src/components/projects-sessions/hub-home/ProjectsPage.svelte';
import '$reports/lib/styles/app-tokens.css';
import '$reports/lib/styles/home-scheme.css';
import '$reports/lib/styles/hub-home/index.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/page-contracts.css';
const root = document.getElementById('app');
root.className = 'home-scheme';
document.body.style.cssText = 'margin:0;padding:16px;background:var(--hx-color-bg,#121210);color:var(--hx-color-text,#f2f0ea)';
const view = {
	overview: null, agents: [], openAsks: [], reminders: [], controlled: [], plans: [], schedule: [],
	pastDue: [], quota: [], projects: [], projectsFailed: false, trackerProjects: null, projectSnapshots: {},
	work: [], owner: true, needsMac: false, linkedComputers: 1, computers: null, trackerConnected: true,
	quotaConnected: true, now: Date.parse('2026-12-20T12:00:00Z')
};
const sampleParts = [
	{ id: 'TasksPage', title: 'Tasks', category: 'Pages', status: 'Built', summary: 'Task board.' },
	{ id: 'ProjectsPage', title: 'Projects', category: 'Pages', status: 'Built', summary: 'Projects overview.' }
];
mount(ProjectsPage, {
	target: root,
	props: {
		view,
		readExplorer: async () => window.sampleParts ?? sampleParts,
		commitBuildFetch: (input, init) => fetch(input, init)
	}
});`;
			}
			return null;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				if (req.url !== '/' && req.url !== '/__projects_live_commit_build__') return next();
				const transformed = await server.transformIndexHtml(req.url, HTML);
				res.statusCode = 200;
				res.setHeader('Content-Type', 'text/html');
				res.end(transformed);
			});
		}
	};
}

let server: ViteDevServer | undefined;
let baseUrl = '';

test.beforeAll(async () => {
	mkdirSync(ARTIFACT_DIR, { recursive: true });
	server = await createServer({
		configFile: false,
		root: resolve('.'),
		resolve: {
			alias: {
				$reports: resolve('src'),
				'$app/environment': resolve('tests/e2e/support/shell/hubEnvironment.ts')
			}
		},
		plugins: [
			pinnedDeps(),
			previewPlugin(),
			svelte({ preprocess: [atomicComponents(), vitePreprocess()] })
		],
		server: { host: '127.0.0.1', port: 0, strictPort: false },
		appType: 'custom'
	});
	await server.listen();
	const addr = server.httpServer?.address();
	if (!addr || typeof addr === 'string') throw new Error('Vite preview server failed to bind.');
	baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.afterAll(async () => {
	await server?.close();
});

/** A build that missed its target, with one recorded test run on the commit shown. */
const REVIEW_ENTRY = {
	...BUILT_FIXTURE.parts[1],
	id: 'PlansPage',
	status: 'built-differs',
	matchPercent: 62,
	designMatch: {
		part: 'PlansPage',
		model: 'mock-model',
		targetPercent: 90,
		maxRounds: 5,
		status: 'max-rounds-reached',
		finalMatchPercent: 62,
		totalElapsedMs: 9000,
		needsReview: true,
		buildId: 'mock-build',
		planTitle: 'Mock plan: rebuild Plans',
		differences: 3,
		rounds: [{ round: 1, matchPercent: 62, elapsedMs: 9000, targetPercent: 90, targetMet: false }]
	},
	testRun: {
		commitSha: SHA_MAIN,
		ranOn: 'linux',
		rows: [
			{
				id: 's',
				name: 'default · phone',
				kind: 'screenshot',
				result: 'fail',
				matchPercent: 62.3456
			},
			{ id: 'u', name: 'PlansPage', kind: 'unit', result: 'ok', durationMs: 40 }
		]
	}
};

for (const viewport of VIEWPORTS) {
	test(`a recorded run shows its review box and breakdown at ${viewport.id}`, async ({ page }) => {
		await page.addInitScript(() => {
			Object.assign(window, {
				sampleParts: [
					{ id: 'PlansPage', title: 'Plans', category: 'Pages', status: 'Built', summary: 'Plans.' }
				]
			});
		});
		await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
		await page.route('**/api/explore/built/harness', (route) =>
			route.fulfill({ json: { ...BUILT_FIXTURE, parts: [REVIEW_ENTRY] } })
		);
		await page.route('**/api/explore/history/*', (route) =>
			route.fulfill({ json: historyFixture('PlansPage') })
		);
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto(`${baseUrl}/__projects_live_commit_build__`, { waitUntil: 'networkidle' });
		await page.getByRole('button', { name: /Tasks, plans and schedules/ }).click();
		await page.locator('[data-part="PartCard"]').first().locator('button.pc-open').click();
		const dialog = page.getByRole('dialog', { name: 'Plans' });
		const box = dialog.locator('[data-harness-component="needs-review-box"]');
		await expect(box).toContainText('62% of 90% · 3 differences to decide');
		await box.scrollIntoViewIfNeeded();
		await page.screenshot({ path: join(ARTIFACT_DIR, `${viewport.id}-needs-review.png`) });
		await dialog.getByRole('button', { name: 'Screenshot cases and checks' }).click();
		const sheet = page.locator('[data-harness-component="test-breakdown-sheet"]');
		await expect(sheet).toContainText('1 · 1 failed');
		await expect(sheet).toContainText('62.3% like the prototype');
		await expect(sheet).toContainText('default · phone');
		await page.screenshot({ path: join(ARTIFACT_DIR, `${viewport.id}-breakdown.png`) });
	});
}

for (const viewport of VIEWPORTS) {
	test(`ProjectsPage fetches live built and commit data at ${viewport.id}`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('response', (res) => {
			if (res.status() >= 400) errors.push(`HTTP ${res.status()} ${res.url()}`);
		});
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});

		await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
		await page.route('**/api/prototypes/imports', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ imports: [] })
			})
		);
		await page.route('**/api/projects/harness/comments*', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ comments: [] })
			})
		);
		await page.route('**/api/projects/harness/platforms', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ platforms: [] })
			})
		);
		await page.route('**/api/projects/harness/apps', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ projectId: 'harness', environments: [] })
			})
		);
		await page.route('**/api/explore/built/harness', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify(BUILT_FIXTURE)
			})
		);
		await page.route('**/api/explore/history/*', (route) => {
			const part = route.request().url().split('/api/explore/history/')[1]?.split('?')[0] ?? '';
			return route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify(historyFixture(part))
			});
		});

		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto(`${baseUrl}/__projects_live_commit_build__`, { waitUntil: 'networkidle' });

		await expect(page.getByText('Harness Hub: 48% used by the app')).toBeVisible();
		await expect(
			page.getByText('58 of 122 pages, components and factories are used by the real app.')
		).toBeVisible();
		await page.getByRole('button', { name: /Tasks, plans and schedules/ }).click();
		await expect(page.locator('[data-part="CommitBadge"]').first()).toContainText('23e1b99');
		await expect(page.locator('[data-part="BuildBadge"]').first()).toContainText('Built, differs');

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(1);

		await page.screenshot({
			path: join(ARTIFACT_DIR, `${viewport.id}-projects-live.png`),
			fullPage: true
		});
		await page.locator('[data-part="PartCard"]').first().locator('button.pc-open').click();
		const dialog = page.getByRole('dialog', { name: 'Tasks' });
		await expect(dialog).toBeVisible();
		await expect(dialog).not.toContainText('65% match · 65% match');
		await expect(page.getByRole('tab', { name: /History/ })).toBeVisible();
		await page.screenshot({
			path: join(ARTIFACT_DIR, `${viewport.id}-part-detail.png`),
			fullPage: true
		});
		await page.getByRole('button', { name: 'Close' }).first().click();

		// Open app viewer and verify PreviewMetaStrip renders commit line + build bar cleanly.
		await page.locator('[data-action="open-app"]').click();
		const appDialog = page.getByRole('dialog', { name: 'Harness' });
		await expect(appDialog).toBeVisible();
		const metaStrip = appDialog.locator('[data-part="PreviewHeaderMeta"]');
		await expect(metaStrip).toBeVisible();
		await expect(metaStrip).toContainText('507a93e');
		await expect(metaStrip).toContainText('main');
		await expect(metaStrip).toContainText('Wire live build status');
		const overlapBoxes = await metaStrip.evaluate((el) => {
			const sha = el.querySelector('.cb-sha')?.getBoundingClientRect();
			const pill = el.querySelector('.cb-pill-wrap')?.getBoundingClientRect();
			const text = el.querySelector('.pvcm-text')?.getBoundingClientRect();
			const intersects = (a: DOMRect, b: DOMRect) =>
				!(
					a.right <= b.left + 1 ||
					b.right <= a.left + 1 ||
					a.bottom <= b.top + 1 ||
					b.bottom <= a.top + 1
				);
			return {
				shaPill: Boolean(sha && pill && intersects(sha, pill)),
				shaText: Boolean(sha && text && intersects(sha, text)),
				pillText: Boolean(pill && text && intersects(pill, text))
			};
		});
		expect(overlapBoxes).toEqual({ shaPill: false, shaText: false, pillText: false });
		await page.screenshot({
			path: join(ARTIFACT_DIR, `${viewport.id}-app-viewer.png`),
			fullPage: true
		});

		expect(errors).toEqual([]);
	});
}

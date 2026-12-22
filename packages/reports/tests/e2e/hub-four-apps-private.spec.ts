import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { pinnedDeps } from './support/pinnedDeps';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const ARTIFACT_DIR = process.env.FOUR_APPS_PRIVATE_SHOTS_DIR ?? 'test-results/four-apps-private';
const ENTRY_ID = '/@four-apps-private-entry.js';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Four Apps Private Access</title></head><body><div id="app"></div><script type="module" src="${ENTRY_ID}"></script></body></html>`;

function mockBundle(label: string) {
	const html = `<!doctype html><html><body><button id="b" onclick="this.textContent='${label} playing'">Play ${label}</button></body></html>`;
	return { html, revision: createHash('sha256').update(html).digest('hex') };
}

const BUNDLES = [
	{ project: 'elan', name: 'Élan', ...mockBundle('Élan') },
	{ project: 'fluora', name: 'Fluora', ...mockBundle('Fluora') },
	{ project: 'nudge', name: 'Nudge', ...mockBundle('Nudge') }
];

function previewPlugin(): Plugin {
	return {
		name: 'four-apps-private-entry',
		resolveId(id) {
			return id === ENTRY_ID ? `\0${ENTRY_ID}` : null;
		},
		load(id) {
			if (id !== `\0${ENTRY_ID}`) return null;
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
const isOwner = new URLSearchParams(location.search).get('owner') !== '0';
const view = {
	overview: null, agents: [], openAsks: [], reminders: [], controlled: [], plans: [], schedule: [],
	pastDue: [], quota: [], projects: [{ id: 'existing-app', name: 'ExistingApp', role: 'owner' }],
	projectsFailed: false, trackerProjects: null, projectSnapshots: {}, work: [], owner: isOwner,
	needsMac: false, linkedComputers: 1, computers: null, trackerConnected: true, quotaConnected: true,
	now: Date.parse('2026-12-20T12:00:00Z')
};
const sampleParts = [
	{ id: 'ProjectsPage', title: 'Projects', category: 'Pages', status: 'Built', summary: 'Projects overview.' }
];
mount(ProjectsPage, { target: root, props: { view, readExplorer: async () => sampleParts } });`;
		},
		configureServer(server) {
			server.middlewares.use(async (req, res, next) => {
				const path = (req.url ?? '').split('?')[0];
				if (path !== '/' && path !== '/__four_apps_private__') return next();
				const transformed = await server.transformIndexHtml(req.url ?? '/', HTML);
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

test('owner sees Harness, Fluora, Nudge, Élan (preserving ExistingApp) with one plan each at 390x844', async ({
	page
}) => {
	const errors: string[] = [];
	const messages = new Map<
		string,
		Array<{ id: string; threadId: string; revision: string; text: string; at: string }>
	>();
	page.on('pageerror', (err) => errors.push(err.message));
	await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
	await page.route('**/api/prototypes/imports*', async (route) => {
		const req = route.request();
		if (req.method() === 'POST') {
			const body = req.postDataJSON();
			const list = messages.get(body.project) ?? [];
			list.push({
				id: body.requestId,
				threadId: body.requestId,
				revision: body.revision,
				text: body.text,
				at: new Date().toISOString()
			});
			messages.set(body.project, list);
			return route.fulfill({ json: { ok: true } });
		}
		const slug = new URL(req.url()).searchParams.get('project');
		if (!slug) {
			return route.fulfill({
				json: {
					projects: BUNDLES.map(({ project, name, revision }) => ({ project, name, revision }))
				}
			});
		}
		const found = BUNDLES.find((entry) => entry.project === slug);
		return found
			? route.fulfill({ json: { ...found, messages: messages.get(slug) ?? [] } })
			: route.fulfill({ status: 404, json: { error: 'not-found' } });
	});

	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${baseUrl}/__four_apps_private__`, { waitUntil: 'networkidle' });

	const picker = page.getByRole('group', { name: 'Choose a project' });
	for (const label of ['Harness', 'ExistingApp', 'Élan', 'Fluora', 'Nudge']) {
		await expect(picker.getByRole('button', { name: label })).toBeVisible();
	}

	for (const name of ['Fluora', 'Nudge', 'Élan']) {
		await picker.getByRole('button', { name }).click();
		const plan = page.getByRole('region', { name: `${name} · Initial plan` });
		await expect(plan).toHaveCount(1);
		await expect(plan.getByRole('button', { name: 'Prototype' })).toBeVisible();
		for (const section of ['Pages', 'Components', 'Factories']) {
			await expect(plan.getByText(section, { exact: true })).toBeVisible();
		}
	}

	await page.screenshot({
		path: join(ARTIFACT_DIR, 'phone-four-apps-elan-plan.png'),
		fullPage: true
	});

	await page
		.getByRole('region', { name: 'Élan · Initial plan' })
		.getByRole('button', { name: 'Prototype' })
		.click();
	const dialog = page.getByRole('dialog', { name: 'Élan' });
	const frame = dialog.locator('iframe');
	await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
	const play = frame.contentFrame().getByRole('button');
	await play.click();
	await expect(play).toHaveText('Élan playing');
	await dialog.getByRole('button', { name: /^Comments,/ }).click();
	await dialog.getByRole('textbox', { name: 'Comment on this part' }).fill('Looks sharp');
	await dialog.getByRole('button', { name: 'Send comment' }).click();
	await expect(dialog.getByText('Looks sharp', { exact: true })).toBeVisible();
	await expect(play).toHaveText('Élan playing');

	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(1);
	expect(errors).toEqual([]);
});

test('non-owner cannot fetch or see private Fluora, Nudge, or Élan imports', async ({ page }) => {
	let importsCalled = 0;
	await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
	await page.route('**/api/prototypes/imports*', (route) => {
		importsCalled++;
		return route.fulfill({ status: 403, json: { error: 'forbidden' } });
	});

	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${baseUrl}/__four_apps_private__?owner=0`, { waitUntil: 'networkidle' });

	const picker = page.getByRole('group', { name: 'Choose a project' });
	await expect(picker.getByRole('button', { name: 'ExistingApp' })).toBeVisible();
	for (const hidden of ['Fluora', 'Nudge', 'Élan']) {
		await expect(picker.getByRole('button', { name: hidden })).toHaveCount(0);
	}
	expect(importsCalled).toBe(0);
});

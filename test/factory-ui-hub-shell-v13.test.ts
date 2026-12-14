import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { compile } from 'svelte/compiler';
import { build as esbuild } from 'esbuild';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { uiModuleCheckIssues } from '../src/commands/development-tooling/factory-command/moduleUnitTestUiCheck';
import { cssToModuleJs } from '../src/commands/development-tooling/factory-command/uiComponentCompanions';
import {
	APP_STATE_STUB_JS,
	APP_STATE_STUB_PATH
} from '../src/commands/development-tooling/factory-command/factoryRunUiRuntime';
import { uiPartMount } from '../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount';
import { buildSignedVisualFixture } from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';

const ROOT = join(import.meta.dirname, '..');
const SHELL_SVELTE = 'packages/reports/src/built/components/HubPagesShell.svelte';
const SHELL_CSS = 'packages/reports/src/built/components/HubPagesShell.css';
const SHELL_LAYOUT_CSS = 'packages/reports/src/built/components/HubPagesShell.layout.css';
const SHELL_TYPES = 'packages/reports/src/built/components/HubPagesShell.types.ts';
const ORIGIN = 'https://candidate.invalid';

const SHELL_PLAN = {
	version: 1 as const,
	target: 'HubPagesShell',
	kind: 'component' as const,
	model: 'test',
	inventory: [],
	components: [],
	issues: [] as string[],
	design: [
		{
			viewport: 'desktop' as const,
			html: '<div class="shell"><header class="topbar"><a id="brand-logo" href="/home">Harness</a></header><nav class="sidebar"></nav><main class="content"></main></div>',
			css: '.shell{display:flex}'
		}
	],
	bindings: [
		{ kind: 'field' as const, selector: '#account-btn .avatar', label: 'Account identity', component: SHELL_SVELTE, prop: 'accountIdentityNameAvatar', factory: 'ReadSession', step: 'read-session', port: 'request', module: 'ReadSession.read-session', moduleSha256: null, definitionSha256: null },
		{ kind: 'field' as const, selector: '.scope', label: 'Scope', component: SHELL_SVELTE, prop: 'activeScopeWorkPersonal', factory: 'ui-local', step: 'activeScopeWorkPersonal', port: 'activeScopeWorkPersonal', module: 'ui-local', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#brand-logo', label: 'Harness', component: SHELL_SVELTE, prop: 'harnessLogoHome', factory: 'route', step: '/home', port: 'navigate', route: '/home', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#nav-home', label: 'Home', component: SHELL_SVELTE, prop: 'home', factory: 'route', step: '/home', port: 'navigate', route: '/home', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#nav-tasks', label: 'Tasks', component: SHELL_SVELTE, prop: 'tasks', factory: 'route', step: '/tasks', port: 'navigate', route: '/tasks', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#nav-reminders', label: 'Reminders', component: SHELL_SVELTE, prop: 'reminders', factory: 'route', step: '/reminders', port: 'navigate', route: '/reminders', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#nav-agents', label: 'Agents', component: SHELL_SVELTE, prop: 'agents', factory: 'route', step: '/agents', port: 'navigate', route: '/agents', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#nav-projects', label: 'Projects', component: SHELL_SVELTE, prop: 'projects', factory: 'route', step: '/projects', port: 'navigate', route: '/projects', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#nav-scheduled', label: 'Scheduled', component: SHELL_SVELTE, prop: 'scheduled', factory: 'route', step: '/scheduled', port: 'navigate', route: '/scheduled', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#nav-plans', label: 'Plans', component: SHELL_SVELTE, prop: 'plans', factory: 'route', step: '/plans', port: 'navigate', route: '/plans', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#nav-settings', label: 'Settings', component: SHELL_SVELTE, prop: 'settings', factory: 'route', step: '/settings', port: 'navigate', route: '/settings', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'route' as const, selector: '#nav-vault', label: 'Vault', component: SHELL_SVELTE, prop: 'vault', factory: 'route', step: '/vault', port: 'navigate', route: '/vault', module: 'route', moduleSha256: null, definitionSha256: null },
		{ kind: 'action' as const, selector: '#scope-work', label: 'Work', component: SHELL_SVELTE, prop: 'workScope', factory: 'ui-local', step: 'workScope', port: 'workScope', module: 'ui-local', moduleSha256: null, definitionSha256: null },
		{ kind: 'action' as const, selector: '#scope-personal', label: 'Personal', component: SHELL_SVELTE, prop: 'personalScope', factory: 'ui-local', step: 'personalScope', port: 'personalScope', module: 'ui-local', moduleSha256: null, definitionSha256: null },
		{ kind: 'action' as const, selector: '#account-btn', label: 'Account', component: SHELL_SVELTE, prop: 'account', factory: 'ui-local', step: 'account', port: 'account', module: 'ui-local', moduleSha256: null, definitionSha256: null },
		{ kind: 'action' as const, selector: '#chief-btn', label: 'Chief of Staff', component: SHELL_SVELTE, prop: 'chiefOfStaff', factory: 'ui-local', step: 'chiefOfStaff', port: 'chiefOfStaff', module: 'ui-local', moduleSha256: null, definitionSha256: null },
		{ kind: 'action' as const, selector: '#nav-more', label: 'More', component: SHELL_SVELTE, prop: 'morePhone', factory: 'ui-local', step: 'morePhone', port: 'morePhone', module: 'ui-local', moduleSha256: null, definitionSha256: null }
	],
	states: [{ name: 'populated', when: 'ready', shows: 'shell' }]
};

function readLiveShellBundle() {
	return {
		files: [
			{ path: SHELL_SVELTE, content: readFileSync(join(ROOT, SHELL_SVELTE), 'utf8') },
			{ path: SHELL_CSS, content: readFileSync(join(ROOT, SHELL_CSS), 'utf8') },
			{ path: SHELL_LAYOUT_CSS, content: readFileSync(join(ROOT, SHELL_LAYOUT_CSS), 'utf8') },
			{ path: SHELL_TYPES, content: readFileSync(join(ROOT, SHELL_TYPES), 'utf8') }
		]
	};
}

describe('HubPagesShell 4-file pipeline support, shell allowlist, and $app/state harness stub', () => {
	test('4-file live HubPagesShell passes verifyUi and module check; unsafe companion files and non-shell $app/state are refused', async () => {
		const bundle = readLiveShellBundle();
		const bundleJson = JSON.stringify(bundle);
		expect(verifyUi(SHELL_PLAN, bundleJson)).toEqual([]);

		// Add data-part marker for module-tests check
		const withMarker = {
			files: bundle.files.map((f) =>
				f.path === SHELL_SVELTE
					? { ...f, content: f.content.replace('<div class="shell hub-shell">', '<div class="shell hub-shell" data-part="HubPagesShell">') }
					: f
			)
		};
		expect(
			await uiModuleCheckIssues(
				[{ part: 'HubPagesShell', path: SHELL_SVELTE }],
				JSON.stringify(withMarker)
			)
		).toEqual([]);

		// Negative 1: runtime code in companion .types.ts is refused
		const badTypes = {
			files: bundle.files.map((f) =>
				f.path === SHELL_TYPES ? { ...f, content: f.content + '\nexport const x = fetch("/evil");\n' } : f
			)
		};
		expect(verifyUi(SHELL_PLAN, JSON.stringify(badTypes)).join(' ')).toMatch(/companion \.types\.ts may contain only type/i);

		// Negative 2: external URL in companion .css is refused
		const badCss = {
			files: bundle.files.map((f) =>
				f.path === SHELL_CSS ? { ...f, content: f.content + '\n.x{background:url(https://evil.example/a.png)}\n' } : f
			)
		};
		expect(verifyUi(SHELL_PLAN, JSON.stringify(badCss)).join(' ')).toMatch(/external or javascript: URLs/i);

		// Negative 3: unsafe <script> inside navItems.icon is refused
		const badIcon = {
			files: bundle.files.map((f) =>
				f.path === SHELL_SVELTE
					? { ...f, content: f.content.replace('<path d="M3 10.5', '<script>alert(1)</script><path d="M3 10.5') }
					: f
			)
		};
		expect(verifyUi(SHELL_PLAN, JSON.stringify(badIcon)).length).toBeGreaterThan(0);

		// Negative 4: $app/state import in a non-shell component is still refused
		const nonShellPlan = {
			...SHELL_PLAN,
			target: 'DemoCard',
			bindings: [
				{ kind: 'field' as const, selector: '.demo', label: 'Demo', component: 'packages/reports/src/built/components/DemoCard.svelte', prop: 'title', factory: 'ui-local', step: 'title', port: 'title', module: 'ui-local', moduleSha256: null, definitionSha256: null }
			]
		};
		const nonShellBundle = JSON.stringify({
			files: [
				{
					path: 'packages/reports/src/built/components/DemoCard.svelte',
					content: `<script lang="ts">import { page } from '$app/state'; let { title }: { title?: string } = $props();</script><div class="demo" data-field="title">{title}</div>`
				}
			]
		});
		expect(verifyUi(nonShellPlan, nonShellBundle).join(' ')).toMatch(/unapproved or duplicate import/i);
	});

	let browser: Browser;
	beforeAll(async () => {
		const chromium = await loadChromium(ROOT);
		browser = await chromium.launch({ chromiumSandbox: true });
	}, 30_000);
	afterAll(async () => {
		await browser?.close();
	});

	test('all 8 HubPagesShell live behaviors mount and pass in isolated Playwright harness with $app/state stub', async () => {
		const bundle = readLiveShellBundle();
		const svelteSrc = bundle.files[0].content;
		const compiled = compile(svelteSrc, { filename: SHELL_SVELTE, modernAst: true, css: 'injected' }).js.code;
		const rt = await esbuild({
			entryPoints: {
				svelte: 'svelte',
				'svelte-internal-client': 'svelte/internal/client',
				'svelte-internal-disclose-version': 'svelte/internal/disclose-version',
				'svelte-internal-flags-legacy': 'svelte/internal/flags/legacy',
				'svelte-store': 'svelte/store',
				clsx: 'clsx'
			},
			bundle: true,
			splitting: true,
			format: 'esm',
			platform: 'browser',
			conditions: ['browser'],
			write: false,
			outdir: '/rt',
			absWorkingDir: ROOT
		});
		const baseModules = new Map<string, string>();
		for (const out of rt.outputFiles) baseModules.set(out.path.slice(out.path.indexOf('/rt/')), out.text);
		baseModules.set(APP_STATE_STUB_PATH, APP_STATE_STUB_JS);
		const importsJson = JSON.stringify({
			imports: {
				svelte: '/rt/svelte.js',
				'svelte/internal/client': '/rt/svelte-internal-client.js',
				'svelte/internal/disclose-version': '/rt/svelte-internal-disclose-version.js',
				'svelte/internal/flags/legacy': '/rt/svelte-internal-flags-legacy.js',
				'svelte/store': '/rt/svelte-store.js',
				clsx: '/rt/clsx.js',
				'$app/state': APP_STATE_STUB_PATH
			}
		});
		baseModules.set('/' + SHELL_SVELTE, compiled);
		baseModules.set('/' + SHELL_CSS, cssToModuleJs(bundle.files[1].content));
		baseModules.set('/' + SHELL_LAYOUT_CSS, cssToModuleJs(bundle.files[2].content));
		baseModules.set('/' + SHELL_TYPES, 'export {};\n');

		const tokensCss = [
			readFileSync(join(ROOT, 'packages/reports/src/lib/styles/app-tokens.css'), 'utf8'),
			readFileSync(join(ROOT, 'packages/desktop/src/lib/styles/workspace-0.css'), 'utf8'),
			readFileSync(join(ROOT, 'packages/reports/src/lib/styles/app-theme-light.css'), 'utf8')
		].join('\n');

		async function mountShell(opts: {
			props: Record<string, unknown>;
			state?: string;
			appStatePathname?: string;
			viewport?: { width: number; height: number };
		}) {
			const planSha256 = 'a'.repeat(64);
			const stateName = opts.state ?? 'populated';
			const signed = buildSignedVisualFixture({
				part: 'HubPagesShell',
				target: SHELL_SVELTE,
				state: stateName,
				planSha256,
				props: opts.props,
				entry: SHELL_PLAN.states[0],
				reach: {
					clicks: [{ selector: '#scope-work' }],
					actions: [
						{ prop: 'workScope', outcome: 'resolves' },
						{ prop: 'personalScope', outcome: 'resolves' },
						{ prop: 'account', outcome: 'resolves' },
						{ prop: 'chiefOfStaff', outcome: 'resolves' },
						{ prop: 'morePhone', outcome: 'resolves' }
					]
				}
			});
			const mounted = await uiPartMount(
				{
					part: 'HubPagesShell',
					target: SHELL_SVELTE,
					planSha256,
					state: stateName,
					visualFixture: signed,
					approvedPlan: { uiWiring: SHELL_PLAN },
					...(opts.appStatePathname !== undefined ? { appStatePathname: opts.appStatePathname } : {})
				},
				SHELL_SVELTE,
				svelteSrc,
				false,
				[
					{ name: 'children', type: 'Snippet', optional: true },
					{ name: 'pathname', type: 'string', optional: true },
					{ name: 'workScope', type: '() => void', optional: true },
					{ name: 'personalScope', type: '() => void', optional: true },
					{ name: 'account', type: '() => void', optional: true },
					{ name: 'chiefOfStaff', type: '() => void', optional: true },
					{ name: 'morePhone', type: '() => void', optional: true },
					{ name: 'accountIdentityNameAvatar', type: 'string', optional: true },
					{ name: 'activeScopeWorkPersonal', type: 'string', optional: true }
				]
			);
			const modules = new Map(baseModules);
			modules.set('/mount.js', mounted.entry);
			const html = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><style>${tokensCss}</style><script type="importmap">${importsJson}</script></head><body><script type="module" src="/mount.js"></script></body></html>`;
			const ctx = await browser.newContext({
				offline: true,
				viewport: opts.viewport ?? { width: 1440, height: 900 }
			});
			await ctx.route('**/*', (route) => {
				const u = new URL(route.request().url());
				if (u.origin !== ORIGIN) return route.abort();
				if (u.pathname === '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
				const body = modules.get(u.pathname);
				return body !== undefined
					? route.fulfill({ contentType: 'text/javascript; charset=utf-8', body })
					: route.abort();
			});
			const page = await ctx.newPage();
			await page.goto(ORIGIN + '/', { waitUntil: 'load' });
			await page.waitForTimeout(80);
			return { ctx, page };
		}

		// 1. populated + 3. workScopeToggle + 5. accountSignInState + 6. chiefOfStaffTrigger (desktop)
		{
			const { ctx, page } = await mountShell({
				props: {
					pathname: '/needs-you/item-1',
					activeScopeWorkPersonal: 'work',
					accountIdentityNameAvatar: 'SE',
					children: { snippetText: 'Slot body text' }
				}
			});
			try {
				expect(await page.locator('.sidebar a.nav-item').count()).toBe(9);
				expect(await page.locator('main.content').textContent()).toContain('Slot body text');
				expect(await page.locator('#nav-home').getAttribute('aria-current')).toBe('page');
				expect(await page.locator('#scope-work').getAttribute('aria-pressed')).toBe('true');
				expect(await page.locator('#scope-personal').getAttribute('aria-pressed')).toBe('false');
				expect(await page.locator('#account-btn .avatar').textContent()).toBe('SE');
				expect(await page.locator('#chief-btn .chief-full').isVisible()).toBe(true);

				await page.locator('#scope-personal').click();
				await page.locator('#account-btn').click();
				await page.locator('#chief-btn').click();
				const log = await page.evaluate(() => (window as unknown as { __harnessActionLog: Array<{ prop: string }> }).__harnessActionLog.map((e) => e.prop));
				expect(log).toEqual(['personalScope', 'account', 'chiefOfStaff']);
			} finally {
				await ctx.close();
			}
		}

		// 2. routeFallbackFromAppState (pathname omitted, $app/state provides /projects)
		{
			const { ctx, page } = await mountShell({
				props: { activeScopeWorkPersonal: 'personal', accountIdentityNameAvatar: 'S' },
				appStatePathname: '/projects/p1'
			});
			try {
				expect(await page.locator('#nav-projects').getAttribute('aria-current')).toBe('page');
				expect(await page.locator('#nav-home').getAttribute('aria-current')).toBeNull();
				// 4. personalScopeToggle
				expect(await page.locator('#scope-personal').getAttribute('aria-pressed')).toBe('true');
				expect(await page.locator('#scope-work').getAttribute('aria-pressed')).toBe('false');
				await page.locator('#scope-work').click();
				const log = await page.evaluate(() => (window as unknown as { __harnessActionLog: Array<{ prop: string }> }).__harnessActionLog.map((e) => e.prop));
				expect(log).toEqual(['workScope']);
			} finally {
				await ctx.close();
			}
		}

		// 2b. routeFallbackFromAppState safe catch when $app/state is unavailable (no crash, no active nav)
		{
			const { ctx, page } = await mountShell({
				props: { activeScopeWorkPersonal: 'work', accountIdentityNameAvatar: 'S' },
				state: 'routeFallbackFromAppState'
			});
			try {
				expect(await page.locator('.sidebar a[aria-current="page"]').count()).toBe(0);
			} finally {
				await ctx.close();
			}
		}

		// 7. phoneTabbarAndMore + 8. phone layout & companion CSS loaded at 390x844
		{
			const { ctx, page } = await mountShell({
				props: { pathname: '/tasks', activeScopeWorkPersonal: 'work', accountIdentityNameAvatar: 'SE' },
				viewport: { width: 390, height: 844 }
			});
			try {
				expect(await page.locator('.sidebar').isVisible()).toBe(false);
				expect(await page.locator('.tabbar').isVisible()).toBe(true);
				expect(await page.locator('.tabbar a.nav-item').count()).toBe(4);
				expect(await page.locator('#chief-btn .chief-short').isVisible()).toBe(true);
				await page.locator('#nav-more').click();
				const log = await page.evaluate(() => (window as unknown as { __harnessActionLog: Array<{ prop: string }> }).__harnessActionLog.map((e) => e.prop));
				expect(log).toEqual(['morePhone']);
				// Companion HubPagesShell.css + HubPagesShell.layout.css were injected and styled .shell + .tabbar
				const tabCols = await page.locator('.tabbar').evaluate((el) => getComputedStyle(el).display);
				expect(tabCols).toBe('grid');
			} finally {
				await ctx.close();
			}
		}
	}, 30_000);
});

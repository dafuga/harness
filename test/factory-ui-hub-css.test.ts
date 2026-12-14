import { join } from 'node:path';
import { symlinkSync, unlinkSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { withTempRepo } from './support/temporary';
import { browser, desk, hub, layout, pin, put, reports, setup, shared } from './support/uiHubCss';
import { runUiPartTester } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTester';
import { hubStyles } from '../src/commands/development-tooling/factory-command/factoryUiHubCss';

const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: load
}));
vi.mock('../src/commands/development-tooling/factory-command/factoryRunUiPartHost', async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	isUiPartTesterHost: () => true
}));
afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});
function stub(html: string[]) {
	load.mockResolvedValue(browser(html));
	vi.stubGlobal('Bun', {
		build: async () => ({
			success: true,
			outputs: [0, 1, 2, 3].map((i) => ({
				path: './lib' + i + '.js',
				text: async () => 'export {};'
			}))
		})
	});
}
test('isolated tester mounts the verified Hub cascade and explicit light theme before the candidate', () =>
	withTempRepo(async (repo) => {
		const req = setup(repo);
		const html: string[] = [];
		stub(html);
		put(repo.root, desk + 'workspace.css', 'body{background:untrusted}');
		pin(repo);
		put(repo.root, reports + 'app-tokens.css', 'body{color:untrusted}');
		await runUiPartTester(
			repo.root,
			{ ...req, css: 'untrusted', theme: 'dark', stylesheets: ['base.css'] },
			join(repo.root, 'out')
		);
		expect(html).toHaveLength(1);
		expect(html[0]).toContain('<html lang="en" data-theme="light">');
		expect(html[0]).toContain('<style data-hub-theme>');
		const order = [
			'--hx-font-family-body:Inter,system-ui,sans-serif',
			":root[data-theme='light']",
			'background:var(--hx-color-background)',
			'.from-design',
			'.from-hub',
			'.from-list',
			'src="/mount.js"'
		].map((x) => html[0].indexOf(x));
		expect(order.every((n) => n > 0)).toBe(true);
		expect(order).toEqual([...order].sort((a, b) => a - b));
		expect(html[0]).toContain('--hx-color-background:#f2efe3');
		expect(html[0]).toContain("default-src 'none'");
		expect(html[0]).not.toMatch(
			/untrusted|NEVER EXECUTE|@import|\.other-app|\.hs-test|@font-face|https:/
		);
	}));
test('defaults to the app theme only when unregistered and never takes freeform CSS or theme overrides', () =>
	withTempRepo(async (repo) => {
		const req = setup(repo);
		const html: string[] = [];
		stub(html);
		await runUiPartTester(
			repo.root,
			{ ...req, uiTheme: undefined, theme: 'light', style: 'body{color:red}' },
			join(repo.root, 'out')
		);
		expect(html[0]).toContain('data-theme="dark"');
		expect(html[0]).not.toContain('body{color:red}');
		expect(() => hubStyles(repo.root, { ...req, uiTheme: 'blue' }, req)).toThrow();
		expect(() => hubStyles(repo.root, { ...req, planCommit: 'HEAD' }, req)).toThrow();
		expect(() => hubStyles(repo.root, { ...req, planSha256: '0'.repeat(64) }, req)).toThrow();
		expect(() => hubStyles(repo.root, req, { ...req, part: 'spoof' })).toThrow();
	}));
test('shared Hub feature styles require a Hub co-target in the pinned plan', () =>
	withTempRepo(async (repo) => {
		const req = setup(repo, [shared + 'Panel.svelte', hub + 'Card.svelte']);
		const style = hubStyles(repo.root, req, req);
		expect(style?.css).toContain('.hs-test-scope');
		expect(style?.css).toContain('.hh-home');
		expect(style?.css).not.toContain('.other-app');
	}));
test.each([
	'src/Panel.svelte',
	'packages/desktop/src/Panel.svelte',
	'packages/reports/src/Panel.svelte',
	shared + 'Panel.svelte'
])('isolates non-Hub plan %s', (path) =>
	withTempRepo(async (repo) => {
		const req = setup(repo, [path]);
		expect(
			hubStyles(
				repo.root,
				{ ...req, app: 'hub', approvedPlan: { shared: [{ path: hub + 'Card.svelte' }] } },
				req
			)
		).toBeUndefined();
	})
);
test('rejects external CSS, import traversal, unapproved siblings, escapes, style breakout and runtime fonts before browser load', () =>
	withTempRepo(async (repo) => {
		const req = setup(repo);
		stub([]);
		for (const css of [
			'@import url("https://example.invalid/x");',
			"@import './private.css';",
			"@import '../../../../reports/src/lib/styles/base.css';",
			"@import './workspace.css';",
			'p{background:url(file:///demo)}',
			'p{background:u\\72l(x)}',
			'p{background:image-set("x" 1x)}',
			'p{color:red}</style><script>1</script>',
			'@font-face{font-family:Fake;src:local("Fake")}'
		]) {
			put(repo.root, desk + 'design-0.css', css);
			const planCommit = pin(repo);
			await expect(
				runUiPartTester(repo.root, { ...req, planCommit }, join(repo.root, 'out'))
			).rejects.toMatchObject({ code: 'PART_REVIEW_FAILED' });
		}
		expect(load).not.toHaveBeenCalled();
	}));
test('missing tokens, symlink blobs and a layout with arbitrary imports fail closed', () =>
	withTempRepo(async (repo) => {
		const req = setup(repo);
		const check = () => {
			const planCommit = pin(repo);
			expect(() => hubStyles(repo.root, { ...req, planCommit }, req)).toThrow();
		};
		const file = join(repo.root, reports + 'app-theme-light.css');
		unlinkSync(file);
		check();
		symlinkSync('app-tokens.css', file);
		check();
		unlinkSync(file);
		put(repo.root, reports + 'app-theme-light.css', ':root{}');
		check();
		put(
			repo.root,
			reports + 'app-theme-light.css',
			":root[data-theme='light']{--hx-color-background:#eee;--hx-color-text:#222;}"
		);
		put(repo.root, layout, "<script>import '../lib/styles/other.css';</script>");
		check();
	}));

test('a later Reports target in the same run inherits neither Hub theme nor shell rules', () =>
	withTempRepo(async (repo) => {
		const req = setup(repo, [
			shared + 'Panel.svelte',
			hub + 'Card.svelte',
			'packages/reports/src/Reports.svelte'
		]);
		const html: string[] = [];
		stub(html);
		for (const row of req['prepared-targets'])
			await runUiPartTester(repo.root, { ...req, ...row }, join(repo.root, 'out'));
		expect(html).toHaveLength(3);
		expect(html[0]).toContain('data-theme="light" class="home-scheme"');
		expect(html[0]).toContain('<body class="home-page hh-home">');
		expect(html[0]).toContain('.hs-test-scope');
		expect(html[1]).toContain('.from-hub');
		expect(html[1]).not.toContain('.hs-test-scope');
		expect(html[2]).not.toMatch(/data-theme|data-hub-theme|\.from-hub|\.hs-test|hx-font-family/);
		expect(html[2]).toContain('src="/mount.js"');
	}));

test('built Hub components and shared Hub parts in a built plan get the pinned light Hub theme', () =>
	withTempRepo(async (repo) => {
		const builtPage = 'packages/reports/src/built/pages/HubHomePage.svelte';
		const sectionHeading = 'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';
		const agentCard = shared + 'HubAgentCard.svelte';
		const choices = shared + 'HubHomeChoices.svelte';
		const boardCards = shared + 'HubHomeBoardCards.svelte';
		const req = setup(repo, [sectionHeading, agentCard, choices, boardCards, builtPage]);
		for (const row of req['prepared-targets'].slice(0, 4)) {
			const style = hubStyles(
				repo.root,
				{ ...req, ...row, uiTheme: undefined, theme: 'dark' },
				row
			);
			expect(style?.theme).toBe('light');
			expect(style?.css).toContain('--hx-color-background:#f2efe3');
			expect(style?.css).toContain('.from-hub');
			expect(style?.slot).toBeUndefined();
		}
		const explicitDark = hubStyles(
			repo.root,
			{ ...req, ...req['prepared-targets'][0], uiTheme: 'dark' },
			req['prepared-targets'][0]
		);
		expect(explicitDark?.theme).toBe('dark');
		expect(() =>
			hubStyles(
				repo.root,
				{ ...req, ...req['prepared-targets'][0], planSha256: '0'.repeat(64) },
				req['prepared-targets'][0]
			)
		).toThrow();
	}));

test.each([
	'packages/reports/src/built/pages/OtherPage.svelte',
	'packages/reports/src/built/components/../Panel.svelte'
])('ignores non-Hub built path %s', (path) =>
	withTempRepo(async (repo) => {
		const req = setup(repo, [path]);
		expect(hubStyles(repo.root, req, req)).toBeUndefined();
	})
);

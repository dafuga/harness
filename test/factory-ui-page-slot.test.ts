import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { runUiPartTester } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTester';
import { hubStyles } from '../src/commands/development-tooling/factory-command/factoryUiHubCss';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';
import { browser, hub, pin, planPath, put, reports, setup, shared } from './support/uiHubCss';

const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: load
}));
vi.mock('../src/commands/development-tooling/factory-command/factoryRunUiPartHost', async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	isUiPartTesterHost: () => true
}));
const dashboard = shared + 'HubHomeDashboard.svelte';
const card = hub + 'built/components/shared-primitives/CardFrame.svelte';
const vault = hub + 'components/projects-sessions/VaultView.svelte';
const workspace = reports + 'hub-home/personal-workspace.css';
const shell = shared + 'HubPagesShell.svelte';
const overview = reports + 'project-overview';
const page = hub + 'built/pages/HubTasksPage.svelte';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

function layout(repo: TemporaryRepo) {
	const write = (path: string, source: string) => put(repo.root, path, source);
	const imports = ['', '-scope', '-responsive']
		.map((s) => "import '$reports/lib/styles/hub-home/personal-shell" + s + ".css';")
		.join('\n');
	write(
		shell,
		`<script lang="ts">${imports}
 import HubHomeDashboard from './HubHomeDashboard.svelte';
 const SCOPED_PAGES: HubPageId[] = ['home','tasks'];
 </script><hx-div class="hs-shell"><hx-nav class="hs-sidebar"></hx-nav><hx-div class="hs-main">
 <hx-header class="hs-topbar"><hx-div class="hs-alerts"></hx-div></hx-header>
 <hx-div class="hs-page-head"><hx-h1 class="hs-page-title">Private title</hx-h1><HubScopeSwitch /></hx-div>
 <hx-div class="hs-content"><HubHomeDashboard /></hx-div></hx-div></hx-div>`
	);
	write(
		shared + 'HubPersonalBoardView.svelte',
		"<script>import '$reports/lib/styles/hub-home/personal-workspace.css';</script>"
	);
	const css = ['', '-cards', '-controls', '-responsive']
		.map((s) => "import '../../../lib/styles/project-overview" + s + ".css';")
		.join('\n');
	write(shared + '../project-overview/ProjectOverview.svelte', '<script>' + css + '</script>');
	write(overview + '.css', '.po-page{padding:var(--outer)}');
	write(overview + '-cards.css', '.po-card{display:flex}');
	write(overview + '-controls.css', '.po-control{display:flex}');
	write(overview + '-responsive.css', '@media(max-width:600px){.po-page{padding:var(--narrow)}}');
	write(workspace, '.hs-shell .hs-content{padding-bottom:var(--clearance)}');
	write(
		reports + 'hub-home/personal-shell.css',
		'.hs-shell{display:grid}.hs-content{padding:var(--inset)}'
	);
	write(
		reports + 'hub-home/personal-shell-scope.css',
		'.hs-scope-segment{min-height:var(--control)}'
	);
	write(
		reports + 'hub-home/personal-shell-responsive.css',
		'@media(max-width:719px){.hs-sidebar{display:none}}'
	);
	write(reports + 'hub-home/base.css', '.hh-home .hh-topbar{min-height:var(--top)}');
}
function prepare(repo: TemporaryRepo, name: string, path: string, asShared = false) {
	const req = setup(repo, [path, card]);
	layout(repo);
	const targets = req['prepared-targets'];
	const section = (i: number) => ({
		id: targets[i].part,
		path: targets[i].path,
		componentName: targets[i].componentName
	});
	const plan = JSON.stringify({
		name,
		schemaVersion: 1,
		sections: asShared ? [section(1)] : [section(1), section(0)],
		shared: asShared ? [{ name: req.part, path }] : []
	});
	put(repo.root, planPath, plan);
	const planSha256 = createHash('sha256').update(plan).digest('hex');
	for (const row of [...targets, ...req['judge-rows']]) row.planSha256 = planSha256;
	return { ...req, planSha256, planCommit: pin(repo) };
}
async function documentFor(repo: TemporaryRepo, req: Record<string, unknown>) {
	const html: string[] = [];
	load.mockResolvedValue(browser(html));
	vi.stubGlobal('Bun', {
		build: async () => ({
			success: true,
			outputs: [0, 1, 2, 3].map((i) => ({
				path: '/lib' + i + '.js',
				text: async () => 'export {};'
			}))
		})
	});
	await runUiPartTester(
		repo.root,
		{ ...req, pageSlot: 'untrusted', slot: 'untrusted', wrapper: 'untrusted' },
		join(repo.root, 'out')
	);
	return html[0];
}
test.each([
	['Home', dashboard],
	['Tasks', page],
	['Vault', vault],
	['HubTasksPage', 'packages/reports/src/built/pages/HubTasksPage.svelte'],
	['HubVaultPage', 'packages/reports/src/built/pages/HubVaultPage.svelte']
])('mounts the verified %s slot without relying on section order', (name, path) =>
	withTempRepo(async (repo) => {
		const req = prepare(repo, name, path);
		put(repo.root, workspace, 'body{color:untrusted}');
		const html = await documentFor(repo, { ...req, uiTheme: undefined });
		expect(html).toContain('class="hs-content"');
		expect(html).toContain('data-page-slot');
		expect(html).toContain(`data-page-scope="${name.includes('Vault') ? 'unscoped' : 'scoped'}"`);
		expect(html).not.toContain('class="hs-sidebar"');
		expect(html).not.toContain('class="hs-page-head"');
		expect(html).not.toContain('class="hh-topbar"');
		expect(html).toContain('padding:44px 52px 104px');
		expect(html).toContain('padding:32px 28px 104px');
		expect(html).toContain('padding:24px 16px 96px');
		if (path.startsWith('packages/reports/src/built/')) {
			expect(html).toContain('data-theme="light"');
		}
		expect(html).toContain('padding:var(--narrow)');
		expect(html).toContain('padding-bottom:var(--clearance)');
		expect(html).toContain("default-src 'none'");
		expect(html).not.toMatch(/untrusted|Private title|<h1|<button|<nav|data-part=|NEVER EXECUTE/);
	})
);
test.each([
	card,
	hub + 'components/projects-sessions/VaultChief.svelte',
	hub + 'components/projects-sessions/VaultRequests.svelte',
	hub + 'components/projects-sessions/ReminderAgendaTile.svelte',
	'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte',
	'src/HubTasksPage.svelte'
])('keeps standalone %s unwrapped', (path) =>
	withTempRepo(async (repo) => {
		const req = setup(repo, [path]);
		expect(await documentFor(repo, req)).not.toContain('class="hs-content"');
	})
);
test('rejects mismatched plan name for a built reports Hub page', () =>
	withTempRepo((repo) => {
		const req = prepare(repo, 'HubVaultPage', 'packages/reports/src/built/pages/HubTasksPage.svelte');
		expect(() => hubStyles(repo.root, req, req)).toThrow('Cannot verify');
	}));
test('a shared plan row cannot opt into the page wrapper', () =>
	withTempRepo(async (repo) => {
		const req = prepare(repo, 'Tasks', page, true);
		const html = await documentFor(repo, req);
		expect(html).not.toContain('class="hs-content"');
		expect(html).not.toContain('padding:44px 52px 104px');
	}));
test.each([workspace, shell, overview + '-responsive.css'])(
	'rejects broken pinned geometry %s',
	(path) =>
		withTempRepo((repo) => {
			const req = prepare(repo, 'Home', dashboard);
			put(repo.root, path, '.unrelated{display:block}');
			const info = { ...req, planCommit: pin(repo) };
			expect(() => hubStyles(repo.root, info, req)).toThrow('Cannot verify');
		})
);

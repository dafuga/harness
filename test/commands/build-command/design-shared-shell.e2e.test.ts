import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	mockDesignPublisher,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import {
	composeSharedShellArtboard,
	extractPageContent,
	loadSharedShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw } from './designPageDrawFixture';

const repoRoot = process.cwd();

function reorderApprovedNav(layout: string, html: string) {
	if (layout !== 'desktop') return html;
	const home =
		'<div class="n">\n\t\t\t\t\t<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v10H3z" /></svg>Home\n\t\t\t\t</div>';
	const plans =
		'<div class="n">\n\t\t\t\t\t<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z" /></svg>Plans\n\t\t\t\t</div>';
	return html.replace(home, '__SWAP__').replace(plans, home).replace('__SWAP__', plans);
}

function shiftApprovedActive(layout: string, html: string) {
	if (layout === 'desktop')
		return html
			.replace('<div class="n a">', '<div class="n">')
			.replace('<div class="n">', '<div class="n a">');
	if (layout === 'phone')
		return html
			.replace('aria-current="page"', '')
			.replace(
				'<button class="tab" type="button">',
				'<button class="tab" type="button" aria-current="page">'
			);
	return html;
}

function vaultContentOnlyHtml(layout: string) {
	const cols = layout === 'phone' ? 2 : 3;
	const badge =
		layout === 'phone'
			? '<button class="vs-ib" type="button" aria-label="2 computers trusted"><svg width="16" height="16" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/></svg><span>2</span></button>'
			: '<span class="chip">2 computers trusted</span>';
	return `<style>
.vs-page{padding:24px;display:flex;flex-direction:column;gap:20px}
.top{display:flex;align-items:center;gap:12px}
.vs-ib{display:inline-flex;align-items:center;gap:4px;min-height:44px;border:0;background:transparent;color:var(--hx-color-text)}
.vs-tiles{display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:12px}
.vs-tile{aspect-ratio:1/1;padding:14px;border-radius:10px;border:1px solid var(--hx-color-border);background:var(--hx-color-surface-card);display:flex;flex-direction:column;justify-content:space-between}
.vs-btn{min-height:44px;padding:0 16px;border-radius:6px;border:1px solid var(--hx-color-border-strong);background:var(--hx-color-primary-fill);color:var(--hx-color-primary-contrast);font:inherit;font-weight:600}
</style>
<div class="vs-page">
	<header class="top"><h1>Vault settings</h1>${badge}</header>
	<div class="actions"><button class="vs-btn" type="button">Backup</button></div>
	<div class="vs-tiles">
		<div class="vs-tile"><strong>Studio Mac</strong><span>Connected</span></div>
		<div class="vs-tile"><strong>Atlas Book</strong><span>Idle</span></div>
	</div>
	<p class="status">Trusted via your Google account</p>
</div>`;
}

test(
	'self-check fails VaultSettingsPage run-tH8Mcr fixture for drawing a V logo instead of the shared Hub logo',
	() =>
		withTempDir('design-vault-settings-tH8Mcr-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'VaultSettingsPage',
				subdir: 'vault-settings-page-th8mcr',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => p.artboard === 'Desktop' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Tablet' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /logo/i.test(p.problem))).toBe(true);
		}),
	90_000
);

test(
	'self-check fails HubSettingsPage run-pPd9fN fixture for Hub diamond logo and non-shared sidebar/tabbar',
	() =>
		withTempDir('design-hub-settings-pPd9fN-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubSettingsPage',
				subdir: 'hub-settings-page-ppd9fn',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => p.artboard === 'Desktop' && /brand/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Desktop' && /logo/i.test(p.problem))).toBe(true);
			expect(
				problems.some((p) => p.artboard === 'Desktop' && /sidebar|nav|home/i.test(p.problem))
			).toBe(true);
			expect(problems.some((p) => p.artboard === 'Tablet' && /sidebar/i.test(p.problem))).toBe(
				true
			);
			expect(problems.some((p) => p.artboard === 'Phone' && /tab bar/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /active/i.test(p.problem))).toBe(true);
		}),
	90_000
);

test(
	'self-check fails shared shell drift in nav order and wrong active item',
	() =>
		withTempDir('design-shell-order-active-', async (root) => {
			const approvedDir = join(
				repoRoot,
				'test/commands/build-command/fixtures/hub-reminders-page/approved'
			);
			expect(readFileSync(join(approvedDir, 'Desktop.html'), 'utf8')).toContain('Harness Hub');
			const wrongOrder = await pageFixtureDraw(root, {
				page: 'HubRemindersPage',
				subdir: 'hub-reminders-page/approved',
				withReferences: true,
				mutate: reorderApprovedNav
			});
			expect(wrongOrder.receipt.status).toBe('blocked');
			expect(
				wrongOrder.receipt.checks[0]?.problems.some(
					(p) => p.artboard === 'Desktop' && /order/i.test(p.problem)
				)
			).toBe(true);
			const wrongActive = await pageFixtureDraw(root, {
				page: 'HubRemindersPage',
				subdir: 'hub-reminders-page/approved',
				withReferences: true,
				mutate: shiftApprovedActive
			});
			expect(wrongActive.receipt.status).toBe('blocked');
			expect(
				wrongActive.receipt.checks[0]?.problems.some(
					(p) => p.artboard === 'Desktop' && /active/i.test(p.problem)
				)
			).toBe(true);
			expect(
				wrongActive.receipt.checks[0]?.problems.some(
					(p) => p.artboard === 'Phone' && /active/i.test(p.problem)
				)
			).toBe(true);
		}),
	90_000
);

test(
	'drawer receives shared layout components from registry and composes content-only drawings cleanly',
	() =>
		withTempDir('design-shell-compose-', async (root) => {
			const prompts: { stage: string; prompt: string }[] = [];
			const receipt = await drawPageDesign(
				root,
				'VaultSettingsPage',
				{ goal: 'Vault settings inside shared Hub layout' },
				{
					call: mockDesignTracker().call,
					publisher: mockDesignPublisher,
					compareReferences: false,
					model: async (_cwd, { prompt }) => {
						if (prompt.startsWith('Check the rendered artboards')) {
							prompts.push({ stage: 'review', prompt });
							return { costUsd: 0, data: { findings: [] } };
						}
						const layout = /Draw the (\w+) layout/.exec(prompt)![1];
						prompts.push({ stage: layout, prompt });
						return {
							costUsd: 0,
							data: { title: `Vault settings: ${layout}`, html: vaultContentOnlyHtml(layout) }
						};
					}
				}
			);
			expect(receipt.status).toBe('review');
			expect(receipt.checks[0]?.problems).toEqual([]);
			const desktopPrompt = prompts.find((p) => p.stage === 'desktop')!.prompt;
			expect(desktopPrompt).toContain('data-harness-component="sidebar"');
			expect(desktopPrompt).toMatch(/only.*page content/i);
			expect(prompts.find((p) => p.stage === 'phone')!.prompt).toContain(
				'data-harness-component="phone-tab-bar"'
			);
		}),
	90_000
);

test('loadSharedShell extracts canonical 14x14 rect logo and 8 default icons from repo Svelte files', async () => {
	const shell = await loadSharedShell(repoRoot);
	expect(shell.brand).toBe('Harness Hub');
	expect(shell.logoSvg).toContain('viewBox="0 0 14 14"');
	expect(shell.logoSvg).toContain('<rect');
	expect(shell.logoSvg).not.toContain('<circle');
	expect(shell.navItems.length).toBeGreaterThanOrEqual(7);
	expect(new Set(shell.navItems.map((n) => n.iconSvg)).size).toBeGreaterThanOrEqual(7);
	expect(shell.phoneTabs.map((t) => t.label)).toEqual([
		'Home',
		'Tasks',
		'Reminders',
		'Agents',
		'More'
	]);
	const wrapped = composeSharedShellArtboard(
		shell,
		'VaultSettingsPage',
		{ layout: 'desktop', size: { width: 1440, height: 900 } },
		'<header class="top"><h1>Vault</h1></header><main><p>Body</p></main>'
	).html;
	const extracted = extractPageContent(wrapped);
	expect(extracted).toContain('<h1>Vault</h1>');
	expect(extracted).not.toContain('HARNESS_SHELL_TOKENS_START');
});

test(
	'drawer supplies shared Hub shell and canonical logo for ProjectOverviewPage and EntityPage',
	() =>
		withTempDir('design-shell-project-entity-', async (root) => {
			for (const page of ['ProjectOverviewPage', 'EntityPage']) {
				const prompts: { stage: string; prompt: string }[] = [];
				const receipt = await drawPageDesign(
					root,
					page,
					{ goal: `${page} inside shared Hub layout` },
					{
						call: mockDesignTracker().call,
						publisher: mockDesignPublisher,
						compareReferences: false,
						model: async (_cwd, { prompt }) => {
							if (prompt.startsWith('Check the rendered artboards')) {
								prompts.push({ stage: 'review', prompt });
								return { costUsd: 0, data: { findings: [] } };
							}
							const layout = /Draw the (\w+) layout/.exec(prompt)![1];
							prompts.push({ stage: layout, prompt });
							return {
								costUsd: 0,
								data: { title: `${page}: ${layout}`, html: vaultContentOnlyHtml(layout) }
							};
						}
					}
				);
				expect(receipt.status).toBe('review');
				expect(receipt.checks[0]?.problems).toEqual([]);
				const desktopPrompt = prompts.find((p) => p.stage === 'desktop')!.prompt;
				expect(desktopPrompt).toContain('data-harness-component="sidebar"');
				expect(desktopPrompt).toContain('class="sidebar-logo"');
				expect(prompts.find((p) => p.stage === 'phone')!.prompt).toContain(
					'data-harness-component="phone-tab-bar"'
				);
			}
		}),
	90_000
);

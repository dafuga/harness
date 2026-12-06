import { expect, test } from 'vitest';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import {
	mockDesignPublisher,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw } from './designPageDrawFixture';

const repoRoot = process.cwd();

test(
	'self-check fails VaultSettingsPage run-tH8Mcr fixture for drawing a V logo instead of the shared Hub logo',
	() =>
		withTempDir('design-vault-settings-tH8Mcr-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'VaultSettingsPage',
				subdir: 'vault-settings-page-tH8Mcr',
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
				subdir: 'hub-settings-page-pPd9fN',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(
				problems.some((p) => p.artboard === 'Desktop' && /brand/i.test(p.problem))
			).toBe(true);
			expect(
				problems.some((p) => p.artboard === 'Desktop' && /logo/i.test(p.problem))
			).toBe(true);
			expect(
				problems.some((p) => p.artboard === 'Desktop' && /sidebar|nav|home|tasks/i.test(p.problem))
			).toBe(true);
			expect(problems.some((p) => p.artboard === 'Tablet' && /sidebar/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /tab bar/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /active/i.test(p.problem))).toBe(true);
		}),
	90_000
);

test(
	'self-check fails shared shell drift in nav order, extra nav items, and wrong or missing active item',
	() =>
		withTempDir('design-shell-order-active-', async (root) => {
			const approvedDir = join(repoRoot, 'test/commands/build-command/fixtures/hub-reminders-page/approved');
			const desktopHtml = readFileSync(join(approvedDir, 'Desktop.html'), 'utf8');

			const wrongOrder = await pageFixtureDraw(root, {
				page: 'HubRemindersPage',
				subdir: 'hub-reminders-page/approved',
				withReferences: true,
				mutate: (layout, html) => {
					if (layout !== 'desktop') return html;
					return html.replace(
						/<div class="n">\s*<svg[\s\S]*?<\/svg>\s*Home\s*<\/div>\s*<div class="n">/,
						'<div class="n"><svg viewBox="0 0 16 16"><path d="M2 8h12"/></svg>Settings</div><div class="n"><svg viewBox="0 0 16 16"><path d="M2 8h12"/></svg>Home</div><div class="n">'
					).replace(
						/<div class="n">\s*<svg[\s\S]*?<\/svg>\s*Settings\s*<\/div>/,
						''
					);
				}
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
				mutate: (layout, html) => {
					if (layout === 'desktop') {
						return html
							.replace('<div class="n a">', '<div class="n">')
							.replace('<div class="n">', '<div class="n a">');
					}
					if (layout === 'phone') {
						return html
							.replace('aria-current="page"', '')
							.replace('<button class="tab" type="button">', '<button class="tab" type="button" aria-current="page">');
					}
					return html;
				}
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

			expect(desktopHtml).toContain('Harness Hub');
		}),
	90_000
);

test(
	'drawer receives shared layout components from registry and composes content-only drawings cleanly',
	() =>
		withTempDir('design-shell-compose-', async (root) => {
			const prompts: { stage: string; prompt: string }[] = [];
			const tracker = mockDesignTracker();
			const receipt = await drawPageDesign(
				root,
				'VaultSettingsPage',
				{ goal: 'Vault settings inside shared Hub layout' },
				{
					call: tracker.call,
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
							data: {
								title: `Vault settings: ${layout}`,
								html: `<style>
.vs-page{padding:24px;display:flex;flex-direction:column;gap:20px}
.vs-tiles{display:grid;grid-template-columns:repeat(${layout === 'phone' ? 2 : 3},minmax(0,1fr));gap:12px}
.vs-tile{aspect-ratio:1/1;padding:14px;border-radius:10px;border:1px solid var(--hx-color-border);background:var(--hx-color-surface-card);display:flex;flex-direction:column;justify-content:space-between}
.vs-btn{min-height:44px;padding:0 16px;border-radius:6px;border:1px solid var(--hx-color-border-strong);background:var(--hx-color-primary-fill);color:var(--hx-color-primary-contrast);font:inherit;font-weight:600}
</style>
<div class="vs-page">
	<header class="top"><h1>Vault settings</h1><span class="chip">2 computers trusted</span></header>
	<div class="actions"><button class="vs-btn" type="button">Backup</button></div>
	<div class="vs-tiles">
		<div class="vs-tile"><strong>Studio Mac</strong><span>Connected</span></div>
		<div class="vs-tile"><strong>Atlas Book</strong><span>Idle</span></div>
	</div>
	<p class="status">Trusted via your Google account</p>
</div>`
							}
						};
					}
				}
			);
			expect(receipt.status).toBe('review');
			expect(receipt.checks[0]?.problems).toEqual([]);
			const desktopPrompt = prompts.find((p) => p.stage === 'desktop')!.prompt;
			expect(desktopPrompt).toContain('data-harness-component="sidebar"');
			expect(desktopPrompt).toMatch(/only.*page content/i);
			const phonePrompt = prompts.find((p) => p.stage === 'phone')!.prompt;
			expect(phonePrompt).toContain('data-harness-component="phone-tab-bar"');
		}),
	90_000
);

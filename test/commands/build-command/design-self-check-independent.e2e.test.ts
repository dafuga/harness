import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { designProductRules } from '../../../src/commands/development-tooling/build-command/designProductRules';
import { selfCheck } from '../../../src/commands/development-tooling/build-command/designSelfCheck';
import {
	composeSharedShellArtboard,
	loadSharedShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { DesignCanvasService } from '../../../src/services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { withTempDir } from '../../support/temporary';

let browser: Browser;

beforeAll(async () => {
	browser = await (await loadChromium(process.cwd())).launch();
}, 60_000);

afterAll(async () => {
	await browser?.close();
});

const hubBrand =
	'<div class="brand"><svg class="sidebar-logo" viewBox="0 0 14 14" aria-hidden="true"><rect width="14" height="14" rx="4"/></svg>Harness Hub</div>';
const hubLinks = (active = 'Home') =>
	['Home', 'Tasks', 'Reminders', 'Agents', 'Projects', 'Scheduled', 'Plans', 'Settings']
		.map((l) => `<a href="#"${l === active ? ' aria-current="page"' : ''}>${l}</a>`)
		.join('');
const hubTabs = (active = 'Home') =>
	['Home', 'Tasks', 'Reminders', 'Agents', 'More']
		.map((l) => `<a href="#"${l === active ? ' aria-current="page"' : ''}>${l}</a>`)
		.join('');

function hubShellCss(w: number, h: string, dir: 'row' | 'column', darkOnly = false) {
	const themeCss = darkOnly
		? `:root{color-scheme:dark;--bg:#0d1a26;--sf:#101f2d;--tx:#f2f5fa;--bd:#1f3144;--pri:#f3c33b}`
		: `:root{color-scheme:light;--bg:#f2efe3;--sf:#f2f5fa;--tx:#0d1a26;--bd:#d2d6dc;--pri:#755200}
:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--sf:#101f2d;--tx:#f2f5fa;--bd:#1f3144;--pri:#f3c33b}`;
	return `${themeCss}
*{box-sizing:border-box;margin:0}body{width:${w}px;height:${h}px;background:var(--bg);color:var(--tx);font:14px/1.4 system-ui;display:flex;flex-direction:${dir};overflow:hidden}
aside{width:220px;height:${h}px;background:var(--sf);border-right:1px solid var(--bd);padding:16px;display:flex;flex-direction:column;gap:8px;flex:none}
aside a{display:block;padding:6px;color:var(--tx);text-decoration:none}
main{flex:1;padding:24px;display:flex;flex-direction:column;gap:16px;min-width:0}
.tabbar{display:flex;margin-top:auto;background:var(--sf);border-top:1px solid var(--bd);height:64px;align-items:center}
.tabbar a,.tabbar div{flex:1;text-align:center;color:var(--tx);text-decoration:none;font-size:12px}`;
}

async function runSelfCheck(
	root: string,
	target: string,
	boards: { name: string; title: string; size: { width: number; height: number }; html: string }[],
	options: { hasReferences?: boolean; onReviewPrompt?: (prompt: string) => void } = {}
) {
	const run = join(root, 'run');
	mkdirSync(run, { recursive: true });
	const canvas = 'test-canvas';
	const service = new DesignCanvasService(root);
	service.create(canvas, target);
	for (const b of boards)
		service.add(canvas, b.name, { title: b.title, html: b.html, size: b.size });
	return selfCheck({
		browser,
		service,
		root,
		canvas,
		target,
		round: 0,
		hasReferences: options.hasReferences,
		session: {
			cwd: root,
			run,
			budget: 1,
			attempts: [],
			call: async (_cwd, { prompt }) => {
				options.onReviewPrompt?.(prompt);
				return { costUsd: 0, data: { findings: [] } };
			}
		}
	});
}

function threeBoards(
	buildBody: (layout: 'desktop' | 'tablet' | 'phone', h: string) => string,
	options: { darkOnly?: boolean; extraCss?: string } = {}
) {
	const specs = [
		{ name: 'Desktop', layout: 'desktop' as const, w: 1440, h: 900, dir: 'row' as const },
		{ name: 'Tablet', layout: 'tablet' as const, w: 834, h: 1194, dir: 'row' as const },
		{ name: 'Phone', layout: 'phone' as const, w: 390, h: 844, dir: 'column' as const }
	];
	return specs.map(({ name, layout, w, h, dir }) => ({
		name,
		title: name,
		size: { width: w, height: h },
		html: `<!doctype html><html><head><meta charset="utf-8"><meta name="artboard-size" content="${w}x${h}"><style>${hubShellCss(w, String(h), dir, options.darkOnly)}${options.extraCss ?? ''}</style></head><body>${buildBody(layout, String(h))}</body></html>`
	}));
}

test('passes a legit dark-only page while review prompt omits light-polarity requirement', () =>
	withTempDir('sc-dark-only-', async (root) => {
		let reviewPrompt = '';
		const boards = threeBoards(
			(layout) =>
				`${layout === 'phone' ? '' : `<aside>${hubBrand}<nav>${hubLinks('Home')}</nav></aside>`}<main><h1>Game Preview</h1><section class="panel"><p>Dark studio canvas ready for preview playback across all artboards.</p></section></main>${layout === 'phone' ? `<nav class="tabbar">${hubTabs('Home')}</nav>` : ''}`,
			{ darkOnly: true }
		);
		const check = await runSelfCheck(root, 'DarkPreviewPage', boards, {
			onReviewPrompt: (p) => (reviewPrompt = p)
		});
		expect(check.problems).toEqual([]);
		expect(reviewPrompt).toMatch(/dark-only/i);
	}));

test('allows a page whose real code uses rows with a row reference without contradicting rule 10', () =>
	withTempDir('sc-row-ref-', async (root) => {
		const rules = await designProductRules(root);
		expect(rules.join('\n')).toMatch(/n79x63|row lists/i);
		let reviewPrompt = '';
		const boards = threeBoards(
			(layout) =>
				`${layout === 'phone' ? '' : `<aside>${hubBrand}<nav>${hubLinks('Reminders')}</nav></aside>`}<main><h1>Reminders</h1><section class="card"><h2>Work</h2><ul class="rows"><li><span class="name">Send Atlas invoice</span><div class="ac"><span role="button">Done</span></div></li><li><span class="name">Rotate Birch key</span><div class="ac"><span role="button">Done</span></div></li><li><span class="name">Plan Cedar release</span><div class="ac"><span role="button">Done</span></div></li></ul></section></main>${layout === 'phone' ? `<nav class="tabbar">${hubTabs('Reminders')}</nav>` : ''}`,
			{
				extraCss: `.card{background:var(--sf);border:1px solid var(--bd);border-radius:10px;padding:12px}.rows{list-style:none;padding:0}.rows li{display:flex;justify-content:space-between;padding:12px 0;min-height:44px}`
			}
		);
		const check = await runSelfCheck(root, 'HubRemindersPage', boards, {
			hasReferences: true,
			onReviewPrompt: (p) => (reviewPrompt = p)
		});
		expect(check.problems).toEqual([]);
		expect(reviewPrompt.toLowerCase()).not.toMatch(
			/lists drawn as full-width rows instead of content-height compact tiles/
		);
	}));

test('passes a Vault screen inside the shared Hub shell with div phone tabs, sub-nav, entry buttons, and locked non-entry cards', () =>
	withTempDir('sc-vault-in-hub-', async (root) => {
		const boards = threeBoards(
			(layout) => {
				const sidebar =
					layout === 'phone' ? '' : `<aside>${hubBrand}<nav>${hubLinks('Settings')}</nav></aside>`;
				const tabbar =
					layout === 'phone'
						? `<nav class="tabbar"><div>Home</div><div>Tasks</div><div>Reminders</div><div>Agents</div><div class="on">More</div></nav>`
						: '';
				return `${sidebar}<main><header class="top"><div class="brand">Vault</div><h1>Vault requests</h1><nav><a href="#">Entries</a><a href="#">Requests</a></nav></header><section class="entries"><div class="entry"><button class="entry-main" type="button">Atlas Broker</button></div><div class="entry"><button class="entry-main" type="button">Birch Broker</button></div></section><section class="card"><h2>Brokers</h2><ul class="rows"><li>Atlas Mac · Online</li><li>Studio Mac · Online</li></ul></section><div class="status" role="status">Vault locked. Face ID unlocks entries.</div></main>${tabbar}`;
			},
			{
				extraCss: `.top{display:flex;align-items:center;gap:12px}.top nav{display:flex;gap:8px}.entries{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.entry-main{width:100%;min-height:48px;background:var(--sf);border:1px solid var(--bd);border-radius:10px;color:var(--tx)}.card{background:var(--sf);border:1px solid var(--bd);border-radius:10px;padding:12px}`
			}
		);
		const check = await runSelfCheck(root, 'VaultRequestsPage', boards, { hasReferences: true });
		expect(check.problems).toEqual([]);
	}));

test('passes a phone-only sheet without requiring bottom tabs or flagging UI callouts', () =>
	withTempDir('sc-phone-sheet-', async (root) => {
		const sheetHtml = `<!doctype html><html><head><meta charset="utf-8"><meta name="artboard-size" content="390x844"><style>
:root{color-scheme:light;--bg:#f2efe3;--sf:#f2f5fa;--tx:#0d1a26;--bd:#d2d6dc;--pri:#755200}
:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--sf:#101f2d;--tx:#f2f5fa;--bd:#1f3144;--pri:#f3c33b}
*{box-sizing:border-box;margin:0}body{width:390px;height:844px;background:var(--bg);color:var(--tx);font:14px/1.4 system-ui;display:flex;flex-direction:column;justify-content:flex-end}
.sheet{background:var(--sf);border-top:1px solid var(--bd);border-radius:16px 16px 0 0;padding:20px;display:flex;flex-direction:column;gap:12px}
.callout{border-left:3px solid var(--pri);padding:8px 12px}
nav{display:flex;gap:8px;padding-top:8px}
nav button{flex:1;min-height:44px}
</style></head><body><section class="sheet" role="dialog" aria-modal="true"><h1>Approve sign-in</h1><p class="callout">Tap the matching number shown on your new device, then approve with Face ID.</p><nav><button type="button">Cancel</button><button type="button">Deny</button></nav></section></body></html>`;
		let reviewPrompt = '';
		const check = await runSelfCheck(
			root,
			'VaultUnlockSheet',
			[{ name: 'Phone', title: 'Phone', size: { width: 390, height: 844 }, html: sheetHtml }],
			{ onReviewPrompt: (p) => (reviewPrompt = p) }
		);
		expect(check.problems).toEqual([]);
		expect(reviewPrompt).not.toContain('Compare all three sizes');
		expect(reviewPrompt).toMatch(/Review ONLY the attached Phone/i);
	}));

test('passes a 2-card grid on desktop and tablet without flagging row lists or collapsing nested/untitled cards', () =>
	withTempDir('sc-two-card-grid-', async (root) => {
		const shell = await loadSharedShell(process.cwd());
		const specs = [
			{ name: 'Desktop', layout: 'desktop' as const, width: 1440, height: 900 },
			{ name: 'Tablet', layout: 'tablet' as const, width: 834, height: 1194 },
			{ name: 'Phone', layout: 'phone' as const, width: 390, height: 844 }
		];
		const css = `<style>main{flex:1;padding:24px;display:flex;flex-direction:column;gap:16px;min-width:0}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}@media (max-width:900px){.grid{grid-template-columns:1fr}}.card{background:var(--hx-color-surface-card);border:1px solid var(--hx-color-border);border-radius:10px;padding:12px}.rows{list-style:none;padding:0;margin:0}.rows li{padding:10px 0;min-height:44px}</style>`;
		const content = `${css}<main><h1>Overview</h1><section class="grid"><article class="card"><h4>Active</h4><ul class="rows"><li>Atlas build</li><li>Birch deploy</li><li>Cedar audit</li></ul></article><article class="card"><h4>Queued</h4><ul class="rows"><li>Delta sync</li><li>Echo backup</li><li>Foxtrot test</li></ul></article></section></main>`;
		const boards = specs.map(({ name, layout, width, height }) => ({
			name,
			title: name,
			size: { width, height },
			html: composeSharedShellArtboard(
				shell,
				'HubOverviewPage',
				{ layout, size: { width, height } },
				content
			).html
		}));
		const check = await runSelfCheck(root, 'HubOverviewPage', boards, { hasReferences: false });
		expect(check.problems).toEqual([]);
	}));

test('handles date headings (MON 23 NOV), icon spans in counts, and ul.nav li sidebars without false positives', () =>
	withTempDir('sc-dates-and-nav-', async (root) => {
		const ulSidebar = `<aside>${hubBrand}<nav><ul class="nav"><li>Home</li><li>Tasks</li><li>Reminders</li><li>Agents</li><li>Projects</li><li class="active">Scheduled</li><li>Plans</li><li>Settings</li></ul></nav></aside>`;
		const boards = threeBoards(
			(layout) =>
				`${layout === 'phone' ? '' : ulSidebar}<main><h1>Scheduled</h1><section class="card"><h3 class="day">MON 23 NOV</h3><ul class="rows"><li>Dependency sweep</li><li>Backup run</li></ul></section><section class="col"><h2><span class="mk"></span>To do<span class="count">3</span></h2><ul class="rows">${layout === 'phone' ? '<li>Task A</li>' : '<li>Task A</li><li>Task B</li><li>Task C</li>'}</ul>${layout === 'phone' ? '<button class="col-more" type="button">Show 2 more</button>' : ''}</section></main>${layout === 'phone' ? `<nav class="tabbar">${hubTabs('More')}</nav>` : ''}`,
			{
				extraCss: `aside .nav{list-style:none;padding:0;display:flex;flex-direction:column;gap:4px}aside .nav li{padding:6px}.card,.col{background:var(--sf);border:1px solid var(--bd);border-radius:10px;padding:12px}.rows{list-style:none;padding:0}.rows li{padding:10px 0;min-height:44px}`
			}
		);
		const check = await runSelfCheck(root, 'HubScheduledPage', boards, { hasReferences: true });
		expect(check.problems).toEqual([]);
	}));

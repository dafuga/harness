import type { Locator } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { readAppSettings } from '../../../src/commands/development-tooling/build-command/buildAppSettings';
import {
	inspectPlanBoard,
	showArtboard
} from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { detectLayoutLandmarks } from '../../../src/commands/development-tooling/build-command/layoutParts';
import { matchLayoutParts } from '../../../src/commands/development-tooling/build-command/layoutCatalog';
import { mainStepPrompt } from '../../../src/commands/development-tooling/build-command/designPlanStagePrompts';
import { layoutPlanFault } from '../../../src/commands/development-tooling/build-command/layoutPlanFault';
import { pageLooks } from '../../../src/commands/development-tooling/build-command/designLook';
import { partColours } from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import { readThemeTokens } from '../../../src/commands/development-tooling/build-command/buildThemeTokens';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import type { ContractRow } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { partTesterWorkspace } from './partTesterFixture';

const target = 'packages/hub/src/components/shared-primitives/RequestsHeader.svelte';
const artboard = 'designs/requests-page/Desktop.html';

/** The requests page as it was drawn: the header bar of RequestsHeader, inside main. */
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="artboard-size" content="800x600" />
<style>
* { box-sizing: border-box; margin: 0; }
body { background: #f2f5fa; color: #1a2330; font: 13px/18px sans-serif; }
.bar { display: flex; align-items: center; justify-content: space-between; width: 600px;
	height: 56px; padding: 0 16px; background: #ffffff; border-bottom: 1px solid #cfd6e0; }
.bar h1 { font: 600 18px/24px sans-serif; letter-spacing: 0; }
.bar button { padding: 6px 12px; border: 1px solid #cfd6e0; border-radius: 6px; background: #ffffff;
	color: #1a2330; font: 500 13px/18px sans-serif; letter-spacing: 0; }
.list { padding: 16px; }
</style></head><body><main><header class="bar"><h1>Requests</h1>
<button type="button">New request</button></header>
<div class="list"><p>Pack the first box</p><p>Pack the second box</p></div></main></body></html>`;

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	const write = (path: string, text: string) => {
		mkdirSync(dirname(join(workspace.root, path)), { recursive: true });
		writeFileSync(join(workspace.root, path), text);
	};
	write(artboard, html);
	const settings = {
		app: { package: 'packages/hub', pageHeaders: [{ artboard, element: 'header.bar' }] }
	};
	write('harness.build.json', JSON.stringify(settings));
});
afterAll(() => workspace?.remove());

async function headerRows(header: Locator) {
	return (await header.evaluate((header) =>
		[...header.querySelectorAll('h1,button')].map((element) => {
			const { x, y, width, height } = element.getBoundingClientRect();
			const button = element.tagName === 'BUTTON';
			return {
				id:
					'e' + (Array.from(element.ownerDocument.body.querySelectorAll('*')).indexOf(element) + 1),
				kind: button ? 'control' : 'text',
				...(button ? { role: 'button' } : {}),
				value: element.textContent?.trim() ?? '',
				box: { x, y, width, height }
			};
		})
	)) as ContractRow[];
}

/** Crops the drawn header, reads its rows and looks, and finds it with and without the setting. */
async function drawnHeader(root: string, crop: string) {
	const { pageHeaders } = readAppSettings(root);
	return inspectPlanBoard(root, html, async (page) => {
		const viewport = await showArtboard(page, html);
		const header = page.locator('header.bar');
		const bounds = (await header.boundingBox())!;
		const box = {
			x: Math.round(bounds.x),
			y: Math.round(bounds.y),
			width: Math.round(bounds.width),
			height: Math.round(bounds.height)
		};
		await page.screenshot({ path: crop, clip: box });
		const id = await header.evaluate(
			(element) =>
				'e' + (Array.from(element.ownerDocument.body.querySelectorAll('*')).indexOf(element) + 1)
		);
		const board = { artboard, artboardIndex: 0 };
		const found = async (named: typeof pageHeaders) =>
			(await detectLayoutLandmarks(page, { ...board, pageHeaders: named })).find(
				({ layoutRole }) => layoutRole === 'page-header'
			)?.elementId;
		const detected = { named: await found(pageHeaders), unnamed: await found([]) };
		const { looks, tokens } = await pageLooks(page);
		const rows = await headerRows(header);
		const style = { id, ...(looks.get(id)?.style ?? {}) };
		const styled = rows.map((row) => ({ ...row, look: looks.get(row.id) }));
		return { viewport, box, rows, id, style, styled, tokens, detected };
	});
}

test('the page header harness.build.json names is detected, and its part passes its crop', async () => {
	const { root } = workspace;
	const out = join(root, '.cache/out');
	mkdirSync(out, { recursive: true });
	const drawn = await drawnHeader(root, join(out, 'desktop.png'));
	expect(drawn.detected).toEqual({ named: drawn.id, unnamed: undefined });
	const theme = await readThemeTokens(root, target);
	const colours = partColours(
		{ part: 'Page header', style: drawn.style, rows: drawn.styled },
		theme ?? {},
		drawn.tokens
	);
	const read = { blob: 'f1x'.padEnd(40, '0'), viewport: drawn.viewport, elements: 8 };
	const parts = [
		{ part: 'Page header', picture: 'desktop.png', box: drawn.box, rows: drawn.rows, colours }
	];
	const fixed = join(out, 'desktop-rows.json');
	writeFileSync(
		fixed,
		JSON.stringify({ pageName: 'RequestsPage', viewport: drawn.viewport, read, parts })
	);
	const args = ['--part', 'Page header', '--target', target, '--kind', 'layout', '--rows', fixed];
	const exit = await partTesterCheck([...args, '--out', out, '--stem', 'desktop'], root);
	const report = JSON.parse(await readFile(join(out, 'desktop.json'), 'utf8')) as PartReport;
	expect({ exit, failures: report.failures }).toEqual({ exit: 0, failures: [] });
	expect(report.picture?.crop).toBe(join(out, 'desktop.png'));
}, 180_000);

test('a layout PageHeader with phone facts fails when phone hides chips at font-size 0', async () => {
	const { root } = workspace;
	const out = join(root, '.cache/out-phone');
	mkdirSync(out, { recursive: true });
	const drawn = await drawnHeader(root, join(out, 'desktop.png'));
	const phoneHeader = 'packages/hub/src/components/shared-primitives/PhoneChipHeader.svelte';
	const component = `<script module lang="ts">export const example = { title: 'Reminders' };</script>
<script lang="ts">let { title }: { title: string } = $props();</script>
<header class="bar"><h1>{title}</h1><span class="chip" role="img" aria-label="Laptop overloaded">Laptop overloaded</span></header>
<style>.bar{display:flex;justify-content:space-between;align-items:center;height:64px;padding:0 24px}
@media(max-width:600px){.chip{font-size:0;width:44px;height:44px}}</style>`;
	mkdirSync(dirname(join(root, phoneHeader)), { recursive: true });
	writeFileSync(join(root, phoneHeader), component);
	const phone = {
		width: 390,
		height: 844,
		rows: [
			{ id: 'p1', kind: 'text', value: 'Reminders', box: { x: 16, y: 16, width: 105, height: 24 } },
			{ id: 'p2', kind: 'text', value: '1', box: { x: 236, y: 13, width: 6, height: 12 } },
			{ id: 'p39', kind: 'control', role: 'button', value: '1 laptop overloaded', box: { x: 206, y: 6, width: 44, height: 44 } }
		],
		absent: []
	};
	const parts = [{ part: 'Page header', picture: 'desktop.png', box: { ...drawn.box, width: 1220 }, rows: [{ id: 'e1', kind: 'text', value: 'Reminders', box: drawn.rows[0].box }], phone }];
	const fixed = join(out, 'phone-rows.json');
	writeFileSync(fixed, JSON.stringify({ pageName: 'HubRemindersPage', viewport: { width: 1440, height: 960 }, read: { blob: 'f1x'.padEnd(40, '0'), viewport: { width: 1440, height: 960 }, elements: 8 }, parts }));
	const args = ['--part', 'Page header', '--target', phoneHeader, '--kind', 'layout', '--rows', fixed, '--out', out, '--stem', 'phone-header'];
	const exit = await partTesterCheck(args, root);
	const report = JSON.parse(await readFile(join(out, 'phone-header.json'), 'utf8')) as PartReport;
	expect(exit).toBe(1);
	expect(report.failures.some((f) => f.check === 'phone' && f.row === 'p39')).toBe(true);
	expect(report.failures.some((f) => f.seen?.includes('1220px wide'))).toBe(false);
}, 180_000);

/** GameSettingsPage (run-1p8cpv) desktop structure: topbar title strip inside main at y=0. */
const gameSettingsHtml = `<!doctype html><html><head><meta charset="utf-8"><meta name="artboard-size" content="1440x900">
<style>
* { box-sizing: border-box; margin: 0; }
body { width: 1440px; height: 900px; background: #f2efe3; color: #0d1a26; font: 14px/20px sans-serif; }
.shell { display: grid; grid-template-columns: 232px minmax(0, 1fr); width: 100%; height: 100%; }
.sidebar { height: 100%; padding: 16px; background: #ebe7da; border-right: 1px solid #d2d6dc; }
.main { display: flex; flex-direction: column; height: 100%; }
.topbar { display: flex; align-items: center; justify-content: space-between; height: 72px; padding: 0 32px; }
.topbar h1 { font: 600 24px/30px sans-serif; }
.chip { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; background: #f3ad4124; }
.actions { display: flex; gap: 12px; padding: 6px 32px; height: 56px; }
.card { margin: 24px 32px; padding: 16px; background: #fafcfe; border: 1px solid #cfd6e0; }
.card header { height: 48px; }
</style></head><body><div class="shell">
<aside class="sidebar"><nav><a href="#home">Home</a><a href="#settings">Settings</a></nav></aside>
<main class="main">
  <header class="topbar"><h1>Game settings</h1><span class="chip">1 unsaved change</span></header>
  <div class="actions"><button type="button">Save changes</button><button type="button">Discard changes</button></div>
  <section class="card"><header class="card-head"><h2>Atlas</h2></header><p>Difficulty</p></section>
</main></div></body></html>`;

test('GameSettingsPage (run-1p8cpv) title strip matches existing PageHeader and rejects new page header part', async () => {
	const { root } = workspace;
	const existing = [
		{ id: 'Sidebar', layoutRole: 'sidebar' as const, match: 'packages/hub/src/components/shared-primitives/Sidebar.svelte', source: 'packages/hub/src/components/shared-primitives/Sidebar.svelte' },
		{ id: 'PageHeader', layoutRole: 'page-header' as const, match: 'packages/hub/src/components/shared-primitives/PageHeader.svelte', source: 'packages/hub/src/components/shared-primitives/PageHeader.svelte' }
	];
	const detected = await inspectPlanBoard(root, gameSettingsHtml, async (page) => {
		await showArtboard(page, gameSettingsHtml);
		return detectLayoutLandmarks(page, {
			artboard: 'designs/game-settings-page-redraw/Desktop.html',
			artboardIndex: 0
		});
	});
	const planned = matchLayoutParts(detected, existing, 'GameSettingsPage');
	const pageHeader = planned.find((part) => part.layoutRole === 'page-header');
	expect(pageHeader).toMatchObject({
		id: 'PageHeader',
		layoutRole: 'page-header',
		decision: 'reuse',
		source: 'packages/hub/src/components/shared-primitives/PageHeader.svelte',
		rect: { x: 232, y: 0, width: 1208, height: 72 }
	});
	expect(mainStepPrompt(planned)).not.toMatch(/top-bar elements ARE ordinary page content/i);

	// Reproduce run-1p8cpv plan where PageHeader was omitted from layout and planned as a new main part.
	const brokenPlan = {
		pictures: [
			{ name: 'Game Settings Page', file: 'artboard-0.png', x: 0, y: 0, width: 1440, height: 900, sha256: 'a' },
			{ name: 'Sidebar', file: 'layout-0.png', x: 0, y: 0, width: 1440, height: 900, sha256: 'b' },
			{ name: 'Game settings header', file: 'main-0.png', x: 232, y: 0, width: 1208, height: 72, sha256: 'c' }
		],
		layout: [
			{
				id: 'Sidebar',
				layoutRole: 'sidebar' as const,
				name: 'Sidebar',
				decision: 'reuse',
				designMatch: existing[0].match,
				elementId: 'e2',
				rect: { x: 0, y: 0, width: 232, height: 900 },
				viewport: { width: 1440, height: 900 },
				artboardIndex: 0,
				image: 'layout-0.png'
			}
		],
		existingLayouts: existing,
		main: [
			{ name: 'Game Settings Page', image: 'artboard-0.png' },
			{ name: 'Game settings header', description: "Page-specific top bar with the page title h1 'Game settings' and '1 unsaved change'.", image: 'main-0.png' }
		],
		shared: [],
		data: [],
		generation: { steps: [], costUsd: 0 }
	};
	const visual = [
		{ name: 'Game Settings Page', image: 'artboard-0.png', sha256: 'a', elementIds: [], verdict: 'OK', model: 'code', reason: 'ok' },
		{ name: 'Sidebar', image: 'layout-0.png', sha256: 'b', elementIds: ['e2'], verdict: 'OK', model: 'code', reason: 'ok' },
		{ name: 'Game settings header', image: 'main-0.png', sha256: 'c', elementIds: ['e62'], verdict: 'OK', model: 'code', reason: 'ok' }
	];
	expect(layoutPlanFault(brokenPlan, visual)).toMatch(/PageHeader/i);
});

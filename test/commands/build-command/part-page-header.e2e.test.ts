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
	expect(drawn.detected).toEqual({ named: drawn.id, unnamed: drawn.id });
	const noHeadingHtml = html.replace('<h1>Requests</h1>', '<span>Requests</span>');
	const { pageHeaders } = readAppSettings(root);
	const namedOnly = await inspectPlanBoard(root, noHeadingHtml, async (page) => {
		await showArtboard(page, noHeadingHtml);
		const board = { artboard, artboardIndex: 0 };
		const find = async (named: typeof pageHeaders) =>
			(await detectLayoutLandmarks(page, { ...board, pageHeaders: named })).find(
				({ layoutRole }) => layoutRole === 'page-header'
			)?.elementId;
		return { named: await find(pageHeaders), unnamed: await find([]) };
	});
	expect(namedOnly).toEqual({ named: drawn.id, unnamed: undefined });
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

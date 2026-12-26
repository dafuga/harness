import { chromium } from '@playwright/test';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import {
	BLANK_TEXT,
	blanked,
	comparePictures
} from '../src/commands/development-tooling/factory-command/UIPlanFactory/pictureLayout';

const root = mkdtempSync(join(tmpdir(), 'picture-layout-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const card = (word: string, top = 10) =>
	`<body style="margin:0"><div style="margin-top:${top}px;width:200px;height:60px;background:#345;color:#fff">${word}</div>`;

test('new words pass, and a moved, resized, missing or added picture is listed', async () => {
	const browser = await chromium.launch({ headless: true });
	const page = await browser.newPage({ viewport: { width: 240, height: 120 } });
	const shot = async (dir: string, name: string, html: string, height = 100) => {
		mkdirSync(join(root, dir), { recursive: true });
		await page.setContent(html);
		const bytes = await page.screenshot({ clip: { x: 0, y: 0, width: 220, height } });
		writeFileSync(join(root, dir, name + '.png'), bytes);
	};
	for (const dir of ['approved', 'blankApproved', 'blankAgain']) {
		const hide = dir === 'approved' ? '' : BLANK_TEXT;
		for (const name of ['words', 'moved', 'taller', 'gone'])
			await shot(dir, name, card('Invoice') + hide);
	}
	for (const [dir, hide] of [
		['next', ''],
		['blankNext', BLANK_TEXT]
	]) {
		await shot(dir, 'words', card('Parcel') + hide);
		await shot(dir, 'moved', card('Invoice', 14) + hide);
		await shot(dir, 'taller', card('Invoice') + hide, 101);
		await shot(dir, 'added', card('Invoice') + hide);
	}
	await browser.close();
	const sets = Object.fromEntries(
		['approved', 'next', 'blankApproved', 'blankAgain', 'blankNext'].map((key) => [
			key,
			join(root, key)
		])
	) as unknown as Parameters<typeof comparePictures>[0];

	expect(comparePictures(sets, ['added']).map((row) => [row.id, row.what, row.expected])).toEqual([
		['added', 'new, with no approved picture', true],
		['gone', 'not captured any more', false],
		['moved', 'boxes moved inside 0,10,199,73', false],
		['taller', 'size 220x100 became 220x101', false]
	]);
}, 30_000);

test('the word-hiding page of a read-only prototype keeps its pictures within reach', () => {
	const from = join(root, 'source');
	mkdirSync(join(from, 'img'), { recursive: true });
	writeFileSync(join(from, 'img', 'a.jpg'), 'image');
	writeFileSync(join(from, 'index.html'), '<p>Words</p>', { mode: 0o444 });
	chmodSync(from, 0o555);
	const page = blanked(join(from, 'index.html'), join(root, 'copy'));
	chmodSync(from, 0o755);
	expect(readFileSync(page, 'utf8')).toBe('<p>Words</p>' + BLANK_TEXT);
	expect(readFileSync(join(root, 'copy', 'img', 'a.jpg'), 'utf8')).toBe('image');
});

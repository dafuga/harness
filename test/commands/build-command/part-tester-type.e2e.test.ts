import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { ContractRow } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { pageLooks } from '../../../src/commands/development-tooling/build-command/designLook';
import { phoneRows } from '../../../src/commands/development-tooling/build-command/designPhone';
import type { DesignSight } from '../../../src/commands/development-tooling/build-command/part-tester/designSight.types';
import { phoneFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partPhone';
import { partSightScript } from '../../../src/commands/development-tooling/build-command/part-tester/partSightScript';
import { styleMisses } from '../../../src/commands/development-tooling/build-command/part-tester/partStyleChecks';
import type { PageSight } from '../../../src/commands/development-tooling/build-command/part-tester/partVisibility.types';
import { browserErrorCollector } from '../../support/browserTest';
import { builtType, designed, phoneDesigned, phoneTypeArtboard } from './typeFixture';
import { typeArtboard, typeWords } from './typeFixture';

let browser: Browser;
let page: Page;
let script: string;
const errors = browserErrorCollector();
const desk = { width: 800, height: 600 };
const phone = { width: 390, height: 844 };

interface Tester {
	sightPage(rows: object[], values: string[]): PageSight;
	designSight(): DesignSight;
}
type InPage = { partTester: Tester };

beforeAll(async () => {
	script = await partSightScript();
	browser = await chromium.launch();
	const context = await browser.newContext({ viewport: desk });
	errors.watch(context);
	page = await context.newPage();
}, 120_000);
afterAll(async () => {
	await errors.finish();
	await browser?.close();
});

const text = (id: string, value: string) => ({ id, kind: 'text' as const, value });

/** A built part as the tester reads it at one size: the sight of each wanted row. */
async function built(html: string, rows: object[], view = desk) {
	await page.setViewportSize(view);
	await page.setContent(`<!doctype html><html><body><div id="part">${html}</div></body></html>`);
	await page.evaluate(script);
	return page.evaluate(
		([wanted]) => (globalThis as unknown as InPage).partTester.sightPage(wanted, []),
		[rows] as const
	);
}

const said = (misses: string[][]) =>
	misses.map(([wanted, seen]) => `${wanted} | ${seen}`).join('\n');

describe('the typography of the approved desktop artboard, read by script', () => {
	test('weight, tracking and line height are read as numbers, and a wrapped box as its fragments', async () => {
		await page.setViewportSize(desk);
		await page.setContent(typeArtboard);
		const { looks } = await pageLooks(page, script);
		const [eyebrow, title, mark] = ['e2', 'e3', 'e4'].map((id) => looks.get(id)!.style!);
		expect(eyebrow).toEqual(designed.eyebrow);
		expect(title).toEqual(designed.title);
		expect(mark.fragments).toMatchObject({ clone: true, radius: 6, padding: [0, 6, 0, 6] });
		expect(mark.fragments!.count).toBeGreaterThan(1);

		const rows = [text('e2', typeWords.eyebrow), text('e4', typeWords.mark)];
		const right = await built(builtType.desktop.right, rows);
		expect(styleMisses(eyebrow, right.rows[0].style!)).toEqual([]);
		expect(styleMisses(mark, right.rows[1].style!)).toEqual([]);

		// Candidate 6fcddcb65a: bold for bold, and one box cut in two for a box drawn twice.
		const wrong = await built(builtType.desktop.wrong, rows);
		expect(styleMisses(eyebrow, wrong.rows[0].style!)).toEqual([
			['font-weight 600', 'font-weight 700'],
			['letter-spacing 0.08em (0.96px)', 'letter-spacing 0.02em (0.24px)'],
			['line-height 18px (1.5)', 'line-height 16.8px (1.4)']
		]);
		const cut = said(styleMisses(mark, wrong.rows[1].style!));
		expect(cut).toContain('drawn whole (box-decoration-break: clone');
		expect(cut).toContain('radius 6px and padding 0px 6px 0px 6px on every fragment');
		expect(cut).toContain('| box-decoration-break: slice');
	});
});

describe('the typography of the approved phone artboard, read by script', () => {
	const row = (rows: ContractRow[], value: string) => rows.find((one) => one.value === value)!;

	test('each phone row holds its own weight, tracking, line height and cloned fragments', async () => {
		await page.setViewportSize(phone);
		await page.setContent(phoneTypeArtboard);
		await page.evaluate(script);
		const sight = await page.evaluate(() =>
			(globalThis as unknown as InPage).partTester.designSight()
		);
		const rows = phoneRows(sight);
		expect(row(rows, typeWords.eyebrow).look?.style).toEqual(phoneDesigned.eyebrow);
		expect(row(rows, typeWords.title).look?.style).toEqual(phoneDesigned.title);
		const mark = row(rows, typeWords.mark).look!.style!;
		expect(mark).toMatchObject({ ...phoneDesigned.mark, fragments: { clone: true } });
		expect(mark.fragments).toMatchObject({ radius: 6, padding: [0, 4, 0, 4] });

		const wanted = { part: 'Hero', rows: [], phone: { ...phone, rows, absent: [] } };
		const stacked = { rows: [], values: [], built: null, texts: [] };
		const judged = async (html: string) =>
			phoneFailures(wanted, stacked, await built(html, rows, phone), phone)
				.filter(({ check }) => check === 'style')
				.map(({ row, expected, seen }) => `${row}: ${expected} | ${seen}`);
		expect(await judged(builtType.phone.right)).toEqual([]);
		const [eyebrow, title, cut] = await judged(builtType.phone.wrong);
		expect(eyebrow).toBe(
			'p1: letter-spacing 0.08em (0.88px), line-height 14px (1.27), as the phone design draws "FOR PEOPLE WHO BUILD" | letter-spacing 0.02em (0.22px), line-height 15.4px (1.4)'
		);
		expect(title).toContain('p2: text size 26px, font-weight 800');
		expect(cut).toContain('p3: each of its ');
		expect(cut).toContain('radius 6px and padding 0px 4px 0px 4px on every fragment');
		expect(cut).toContain('| box-decoration-break: slice');
	});
});

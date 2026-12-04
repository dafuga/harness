import type { Locator } from '@playwright/test';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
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
import { createTempDirectory } from '../../support/temporary';

const target = 'packages/hub/src/components/shared-primitives/PageHeader.svelte';
const cases = [
	{ pageName: 'HubAgentsPage', selectors: ['header.header .title', '.title'] },
	{ pageName: 'VaultRequestsPage', selectors: ['header.bar', 'header.navbar'] },
	{ pageName: 'HubInviteDialog', selectors: ['header.dh', 'header.head'] },
	{ pageName: 'HubSettingsHomePage', selectors: ['header.topbar', 'header.topbar'] },
	{ pageName: 'HubScheduledDialog', selectors: ['header.head', 'header.head'] }
];

async function headerRows(header: Locator) {
	return (await header.evaluate((header) => {
		const elements = header.matches('.title')
			? [header]
			: [...header.querySelectorAll('h1,h2,p,button')];
		return elements.map((element) => {
			const { x, y, width, height } = element.getBoundingClientRect();
			const button = element.tagName === 'BUTTON';
			const value = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
			return {
				id:
					'e' + (Array.from(element.ownerDocument.body.querySelectorAll('*')).indexOf(element) + 1),
				kind: button ? 'control' : 'text',
				...(button ? { role: 'button' } : {}),
				value,
				box: { x, y, width, height }
			};
		});
	})) as ContractRow[];
}

async function approvedCrop(pageName: string, selector: string, phone: boolean, crop: string) {
	const repo = process.cwd();
	const record = JSON.parse(
		await readFile(join(repo, 'designs/pages', pageName + '.json'), 'utf8')
	);
	expect(record.decision).toBe('approved');
	const { path, blob } = record.artboards[Number(phone)] as { path: string; blob: string };
	const html = await readFile(join(repo, path), 'utf8');
	const measured = await inspectPlanBoard(repo, html, async (page) => {
		const viewport = await showArtboard(page, html);
		const header = page.locator(selector);
		const failures: string[] = [];
		page.on('pageerror', (error) => failures.push(error.message));
		const bounds = await header.boundingBox();
		if (!bounds) throw new Error('Approved header is not visible');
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
		if (pageName === 'VaultRequestsPage' && !phone) {
			const layouts = await detectLayoutLandmarks(page, { artboard: path, artboardIndex: 0 });
			expect(layouts.find(({ layoutRole }) => layoutRole === 'page-header')?.elementId).toBe(id);
		}
		const { looks, tokens } = await pageLooks(page);
		const rows = await headerRows(header);
		expect(failures).toEqual([]);
		const style = { id, ...(looks.get(id)?.style ?? {}) };
		const styled = rows.map((row) => ({ ...row, look: looks.get(row.id) }));
		return { viewport, box, rows, style, styled, tokens };
	});
	return { ...measured, blob };
}

const variants = cases.flatMap(({ pageName, selectors }) =>
	selectors.map((selector, index) => ({ pageName, selector, phone: index === 1 }))
);

test.each(variants)(
	'$pageName phone=$phone uses its approved PageHeader crop',
	async (variant) => {
		const { pageName, selector, phone } = variant;
		const root = await createTempDirectory('page-header-crop-');
		const keep = process.env.HARNESS_HEADER_EVIDENCE;
		const out = keep ? resolve(keep, pageName) : root;
		await mkdir(out, { recursive: true });
		try {
			const stem = phone ? 'phone' : 'desktop';
			const picture = stem + '.png';
			const { viewport, rows, box, blob, style, styled, tokens } = await approvedCrop(
				pageName,
				selector,
				phone,
				join(out, picture)
			);
			const theme = await readThemeTokens(process.cwd(), target);
			const colours = partColours(
				{ part: 'Page header', style, rows: styled },
				theme ?? {},
				tokens
			);
			const fixed = join(out, stem + '-rows.json');
			const read = { blob, viewport, elements: rows.length };
			const checkedRows =
				pageName === 'HubInviteDialog' && !phone
					? rows.map((row, index) => {
							const measured = styled[index]?.look?.style;
							return row.kind === 'text' && measured ? { ...row, look: { style: measured } } : row;
						})
					: rows;
			const parts = [{ part: 'Page header', picture, box, rows: checkedRows, colours }];
			await writeFile(fixed, JSON.stringify({ pageName, viewport, read, parts }));
			await partTesterCheck([
				'--part',
				'Page header',
				'--target',
				target,
				'--kind',
				'layout',
				'--rows',
				fixed,
				'--out',
				out,
				'--stem',
				stem
			]);
			const report = JSON.parse(await readFile(join(out, stem + '.json'), 'utf8')) as PartReport;
			expect(report.failures, stem).toEqual([]);
			expect(report.picture?.crop).toBe(join(out, picture));
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	},
	120_000
);

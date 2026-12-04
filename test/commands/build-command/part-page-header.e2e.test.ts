import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import {
	inspectPlanBoard,
	showArtboard
} from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import type { ContractRow } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { createTempDirectory } from '../../support/temporary';
import { rm } from 'node:fs/promises';

const target = 'packages/hub/src/components/shared-primitives/PageHeader.svelte';
const cases = [
	{ pageName: 'HubInviteDialog', selectors: ['header.dh', 'header.head'] },
	{ pageName: 'HubSettingsHomePage', selectors: ['header.topbar', 'header.topbar'] },
	{ pageName: 'HubScheduledDialog', selectors: ['header.head', 'header.head'] }
];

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
		const box = await header.boundingBox();
		expect(box).toBeTruthy();
		await header.screenshot({ path: crop });
		const rows = (await header.locator('h1,h2,p,button').evaluateAll((elements) =>
			elements.map((element, index) => {
				const { x, y, width, height } = element.getBoundingClientRect();
				const button = element.tagName === 'BUTTON';
				const value = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
				return {
					id: 'e' + index,
					kind: button ? 'control' : 'text',
					...(button ? { role: 'button' } : {}),
					value,
					box: { x, y, width, height }
				};
			})
		)) as ContractRow[];
		expect(failures).toEqual([]);
		return { viewport, box: box!, rows };
	});
	return { ...measured, blob };
}

test.each(cases)(
	'$pageName uses its approved PageHeader crop',
	async ({ pageName, selectors }) => {
		const root = await createTempDirectory('page-header-crop-');
		const keep = process.env.HARNESS_HEADER_EVIDENCE;
		const out = keep ? resolve(keep, pageName) : root;
		await mkdir(out, { recursive: true });
		try {
			for (const [index, selector] of selectors.entries()) {
				const stem = index ? 'phone' : 'desktop';
				const picture = stem + '.png';
				const { viewport, rows, box, blob } = await approvedCrop(
					pageName,
					selector,
					Boolean(index),
					join(out, picture)
				);
				const fixed = join(out, stem + '-rows.json');
				const read = { blob, viewport, elements: rows.length };
				const parts = [{ part: 'Page header', picture, box, rows }];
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
			}
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	},
	120_000
);

import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { atlas, borealis, hostedFixture, tip } from './hosted-fixture';

const canvases = [
	['tracker-inbox', 'Tracker inbox page', 2],
	['vault-requests', 'Vault requests page', 2],
	['needs-you', 'Hub needs you page', 2],
	['model-picker', 'Model picker dialog', 1],
	['project-gate', 'Project gate page', 2],
	['settings-home', 'Hub settings home', 2]
] as const;
const summaries = canvases.map(([name, title, artboards]) => ({ name, title, artboards }));

async function screenshot(page: Page, name: string) {
	const folder = process.env.DESIGNS_INDEX_PROOF_DIR;
	if (!folder) return;
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(
			[...document.images].filter((img) => img.getClientRects().length).map((img) => img.decode())
		);
		await new Promise<void>((ready) =>
			requestAnimationFrame(() => requestAnimationFrame(() => ready()))
		);
	});
	await page.screenshot({ path: join(folder, `designs-index-${name}.png`), fullPage: true });
}

test('the Designs index lists only the selected project and opens the pinned canvas', async ({
	page
}) => {
	const fixture = await hostedFixture(page);
	await chooseTheme(page, 'light');
	const reads: { project: string; query: Record<string, string>; method: string }[] = [];
	await page.route('**/api/projects/*/designs**', (route) => {
		const url = new URL(route.request().url());
		const project = url.pathname.split('/')[3];
		const query = Object.fromEntries(url.searchParams);
		reads.push({ project, query, method: route.request().method() });
		const shown = project === atlas ? summaries : [];
		const selected = shown.find(({ name }) => name === query.canvas);
		return route.fulfill({
			json: {
				commit: tip,
				branch: 'main',
				branches: ['main'],
				canvases: shown,
				canvas: selected ? { name: selected.name, title: selected.title, boards: [] } : null
			}
		});
	});
	if (process.env.DESIGNS_INDEX_PROOF_DIR) {
		await page.addInitScript(() =>
			document.addEventListener('DOMContentLoaded', () => {
				const badge = document.createElement('span');
				badge.textContent = 'MOCK';
				badge.style.cssText =
					'position:fixed;bottom:8px;right:8px;z-index:2000;padding:4px 8px;background:#1f2937;color:white;font:600 12px system-ui';
				document.body.append(badge);
			})
		);
	}

	await page.goto('/designs');
	const picker = page.getByRole('combobox', { name: 'Project' });
	const create = page.getByRole('button', { name: 'New design' });
	const list = page.getByRole('list', { name: 'Design canvases' });
	await expect(picker).toBeVisible();
	await expect(page.getByText('Choose a project to see its designs.')).toBeVisible();
	expect(reads).toEqual([]);

	await picker.selectOption(atlas);
	for (const [label, width, height] of [
		['desktop', 1440, 900],
		['tablet', 820, 900],
		['compact-tablet', 641, 900],
		['phone', 390, 844]
	] as const) {
		await page.setViewportSize({ width, height });
		await expect(page.getByRole('heading', { name: 'Harness · Designs' })).toBeVisible();
		await expect(create).toBeDisabled();
		await expect(list.getByRole('button')).toHaveCount(6);
		await expect(list.getByRole('button', { name: /Model picker dialog/ })).toHaveText(
			/1 artboard\b/
		);
		await expect(list.getByText('Review unavailable')).toHaveCount(6);
		await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		if (process.env.DESIGNS_INDEX_PROOF_DIR)
			await expect(page.getByText('MOCK', { exact: true })).toBeVisible();
		await screenshot(page, label);
		if (width >= 768) {
			await expect(
				page
					.getByRole('complementary')
					.filter({ has: page.getByRole('navigation', { name: 'Primary' }) }),
				'the built Sidebar keeps its designed rail width'
			).toHaveCSS('width', '220px', { timeout: 1000 });
		}
		const title = await list.getByRole('button').first().locator('.canvas-title').boundingBox();
		expect(title?.width, 'room for the canvas title beside its icon').toBeGreaterThan(64);
	}

	await picker.selectOption(borealis);
	await expect(page.getByText('No design canvases in this project.')).toBeVisible();
	await expect(list).toHaveCount(0);
	await picker.selectOption(atlas);
	await list.getByRole('button', { name: /Model picker dialog/ }).click();
	await expect(page).toHaveURL(
		new RegExp(`/projects/${atlas}/designs/model-picker\\?branch=main&commit=${tip}$`)
	);
	await expect
		.poll(() => reads.at(-1))
		.toEqual({
			project: atlas,
			query: { branch: 'main', commit: tip, canvas: 'model-picker' },
			method: 'GET'
		});
	expect(fixture.calls.filter(({ method }) => method !== 'GET')).toEqual([]);
	expect(reads.map(({ project }) => project)).toEqual([atlas, borealis, atlas, atlas]);
	expect(reads.every(({ method }) => method === 'GET')).toBe(true);
	await page.goBack();
	await expect(picker).toHaveValue(atlas);
	await expect(list.getByRole('button')).toHaveCount(6);
});

test('the Designs page requests no projects while signed out', async ({ page }) => {
	const fixture = await hostedFixture(page, { signedIn: false });
	await page.goto('/designs');
	await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'New design' })).toHaveCount(0);
	expect(fixture.calls.filter(({ path }) => path.startsWith('/api/projects'))).toEqual([]);
});

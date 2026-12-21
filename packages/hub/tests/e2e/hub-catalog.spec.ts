import { test, expect } from '../../../../test/support/browserTest';
import { homeClock } from './hub-home-fixture-data';
import { ada } from './hosted-fixture';
import { catalogCapture, catalogDirectory } from './hub-home-capture';
import { listProjectPlatforms } from '../../src/lib/factories/PlatformsServerFactory';
import type { Capture } from './hub-catalog-fixture.types';
import { fixture, account, publishHome } from './hub-catalog-fixture';
import { enter, checkPlatforms } from './hub-catalog-flow';
const directory = catalogDirectory();
const sizes = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 768, height: 1024 },
	phone: { width: 390, height: 844 }
};
const pages =
	'home tasks reminders agents computers projects platforms prototype app plans vault settings signin'.split(
		' '
	);
test.use({
	timezoneId: 'UTC',
	locale: 'en-US',
	deviceScaleFactor: 1,
	reducedMotion: 'reduce',
	serviceWorkers: 'block'
});
test.skip(!directory, 'Focus the Hub catalog spec or set HUB_CATALOG_CAPTURE_DIR');
test('exports the dark Hub catalog with verified Home in Open prototype', async ({
	page,
	baseURL
}) => {
	test.setTimeout(180000);
	const { state, snapshot } = await fixture(page, baseURL!);
	const projection = listProjectPlatforms({ projectId: 'harness', revision: 'sample' });
	if (!projection.ok) throw Error(projection.message);
	await page.route('**/api/projects/harness/platforms', (route) =>
		route.fulfill({ json: projection.data })
	);
	const catalog = catalogCapture(directory!, {
		platforms: projection.data,
		homeClock,
		snapshot,
		actor: ada,
		account,
		projects: state.data.projects
	});
	const captures: Capture[] = [];
	for (const [viewport, size] of Object.entries(sizes)) {
		await page.setViewportSize(size);
		for (const slug of pages) {
			state.signedIn = slug !== 'signin';
			const marker = await enter(page, slug);
			await expect(marker, slug).toBeVisible({ timeout: 15000 });
			if (slug === 'prototype') {
				await expect(marker).toHaveJSProperty('naturalWidth', size.width);
				const picker = page.getByRole('combobox', { name: 'Screen size' });
				if (captures.length === 1) await expect(picker).toHaveCount(0);
				else {
					await expect(picker).toBeVisible();
					await expect(picker.locator('option')).toHaveCount(captures.length);
					await expect(picker.locator('option:checked')).toContainText(viewport);
				}
			}
			await page.mouse.move(0, 0);
			await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
			await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
			await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
			const image = await catalog.save(page, slug, viewport, size);
			if (slug === 'platforms') await checkPlatforms(page);
			if (slug === 'home') await publishHome(page, image, captures, directory!);
		}
	}
	catalog.finish(
		pages.flatMap((slug) => Object.keys(sizes).map((view) => slug + '-' + view + '.png')).sort()
	);
});

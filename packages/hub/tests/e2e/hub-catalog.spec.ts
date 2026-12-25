import { checkInteractions } from '../../../engine/src/lib/development-tooling/pictures';
import { screenSizes } from '../../../../scripts/shared-checks/TestFactory/pictureSets';
import checks from '../../../../designs/hub-checks.json' with { type: 'json' };
import registry from '../../../../designs/page-operations.json' with { type: 'json' };
import { test, expect } from '../../../../test/support/browserTest';
import { homeClock } from './hub-home-fixture-data';
import { ada } from './hosted-fixture';
import { catalogCapture, catalogDirectory } from './hub-home-capture';
import { listProjectPlatforms } from '../../src/lib/factories/PlatformsServerFactory';
import { explorerParts } from '../../../reports/src/lib/projects-sessions/hub-home/ProjectsFactory';
import type { Capture } from './hub-catalog-fixture.types';
import {
	importedProject,
	fixture,
	account,
	componentNames,
	publishHome,
	reminder
} from './hub-catalog-fixture';
import { enter, openPlatforms } from './hub-catalog-flow';
const directory = catalogDirectory();
const sizes = {
	desktop: screenSizes.desktop,
	tablet: screenSizes.tablet,
	phone: screenSizes.phone
};
const pages = checks.pages;

// Check the catalog reader with the images just captured. Nothing gets published.
async function checkCatalogReview(slug: string, pictures: Capture[]) {
	const { name, entry } = registry.pages[slug as keyof typeof registry.pages];
	const images = pictures.map(({ viewport, file, bytes, sha256 }) => ({
		viewport,
		bytes,
		sha256,
		state: 'default',
		path: '/api/explore/screenshot/' + file
	}));
	expect(images.map((image) => image.viewport)).toEqual(Object.keys(sizes));
	for (const image of images) {
		expect(image.bytes).toBeGreaterThan(0);
		expect(image.sha256).toMatch(/^[a-f0-9]{64}$/);
	}
	const screenshots = Object.fromEntries(images.map((i) => [i.viewport, i.path]));
	const [part] = explorerParts({
		project: 'Harness',
		source: 'live',
		counts: { pages: 1, components: 0, factories: 0, completeFactories: 0 },
		components: [],
		factories: [],
		pages: [
			{
				name,
				kind: 'page',
				group: 'hub',
				path: entry,
				status: 'Built',
				usedBy: [],
				screenshots,
				captures: [...images, { ...images[1]!, path: images[2]!.path }]
			}
		]
	});
	const review = part!.published!;
	expect(review.images).toEqual(images);
	expect(review.comment).toBeUndefined();
	await expect(review.image({ ...review.images[0]!, sha256: '0'.repeat(64) })).rejects.toThrow(
		'Unknown published image'
	);
}

test.skip(!directory, 'Focus the Hub catalog spec or set HUB_CATALOG_CAPTURE_DIR');
test.describe('Page pictures', () => {
	test.use({
		timezoneId: 'UTC',
		locale: 'en-US',
		deviceScaleFactor: 1,
		reducedMotion: 'reduce',
		serviceWorkers: 'block'
	});
	test('exports the dark Hub catalog with verified Home in Open prototype', async ({
		page,
		baseURL
	}) => {
		test.setTimeout(180000);
		expect([...pages].sort()).toEqual(Object.keys(registry.pages).sort());
		const first = await page.request.get('/?page=plans');
		expect(first.status()).toBe(200);
		expect(first.headers()['cache-control']).toContain('no-store');
		expect((await first.text()).replace(/<script[\s\S]*?<\/script>/g, '')).toContain(
			'Sign in to Harness'
		);
		const anonymous = await page.request.get('/api/hub-home?page=signin&operation=sessionStatus');
		expect(anonymous.status()).toBe(200);
		expect(await anonymous.json()).toMatchObject({ actor: null });
		for (const query of [
			'page=settings&operation=devices',
			'page=signin&operation=devices',
			'page=signin&operation=sessionStatus&owner=other'
		]) {
			const denied = await page.request.get('/api/hub-home?' + query);
			expect(denied.status()).toBe(404);
		}
		const { state, snapshot } = await fixture(page, baseURL!);
		await page.route(/\/api\/hub-home\?page=prototype&operation=imports$/, (route) =>
			route.fulfill({ json: { projects: [] } })
		);
		const projection = listProjectPlatforms({ projectId: 'harness', revision: 'sample' });
		if (!projection.ok) throw Error(projection.message);
		await page.route(
			/\/api\/hub-home\?page=platforms&operation=platforms&arg\.project=harness$/,
			(route) => route.fulfill({ json: projection.data })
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
		const reviews = new Map<string, Capture[]>(pages.map((slug) => [slug, []]));
		const renderer = await page.context().newCDPSession(page);
		const sources = new Set<string>();
		const bypasses = new Set<string>();
		page.on('request', (request) => {
			const url = new URL(request.url());
			if (url.pathname === '/api/hub-home')
				sources.add(
					[
						url.searchParams.get('page'),
						url.searchParams.get('operation') ?? url.searchParams.get('resource') ?? 'snapshot'
					].join('/')
				);
			if (
				/^\/api\/(computers|hub-personal|prototypes\/imports|projects\/[^/]+\/(apps|platforms)|explore|auth\/status)$/.test(
					url.pathname
				)
			)
				bypasses.add(url.pathname);
		});
		for (const [viewport, size] of Object.entries(sizes)) {
			await page.setViewportSize(size);
			for (const slug of pages) {
				state.signedIn = slug !== 'signin';
				const started = performance.now();
				const marker = slug === 'platforms' ? await openPlatforms(page) : await enter(page, slug);
				if (slug === 'prototype') {
					const dialog = page.getByRole('dialog', { name: 'Home', exact: true });
					await expect(dialog.getByRole('combobox', { name: 'Hub page' })).toHaveValue('home');
					await expect(dialog.getByRole('region', { name: 'Next reminders' })).toContainText(
						reminder.title
					);
				} else await expect(marker, slug).toBeVisible({ timeout: 15000 });
				const renderMs = Math.round(performance.now() - started);
				const heap = (await renderer.send('Runtime.getHeapUsage')).usedSize;
				console.log(JSON.stringify({ slug, viewport, renderMs, rendererHeapBytes: heap }));
				if (slug === 'prototype') {
					const sourceImage = page
						.getByRole('img', { name: 'Picture of Home Page', includeHidden: true })
						.first();
					// The card keeps its desktop thumbnail. The live preview has a separate saved image per viewport.
					await expect(sourceImage).toHaveJSProperty('naturalWidth', sizes.desktop.width);
					const saved = await page.evaluate(async (file) => {
						const image = new Image();
						image.src = '/api/explore/screenshot/' + file;
						await image.decode();
						return { width: image.naturalWidth, height: image.naturalHeight };
					}, captures.at(-1)!.file);
					expect(saved).toEqual(size);
					const picker = page.locator('.prototype .sizes select');
					if (captures.length === 1) await expect(picker).toHaveCount(0);
					else {
						if (size.width <= 640) await expect(picker).toBeHidden();
						else await expect(picker).toBeVisible();
						await expect(picker.locator('option')).toHaveCount(captures.length);
						await expect(picker.locator('option:checked')).toContainText(viewport);
					}
				}
				await page.mouse.move(0, 0);
				await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
				await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
				await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
				const image = await catalog.save(page, slug, viewport, size);
				reviews.get(slug)!.push(image);
				if (slug === 'platforms') {
					await expect(page.locator('.proj-summary')).toHaveText('Harness runs on 5 platforms');
					for (const name of [
						'13 pages on iOS',
						`${componentNames.length} components on Web`,
						'20 app factories on Web',
						'29 server factories on Cloudflare Worker'
					]) {
						await expect(marker.getByRole('button', { name, exact: true })).toBeVisible();
					}
					await marker.getByRole('button', { name: '4 adapters on iOS' }).click();
					await marker.getByRole('button', { name: 'Only here' }).click();
					await marker.getByText('iPhone Vault', { exact: true }).click();
					const sheet = page.getByRole('dialog', { name: 'iPhone Vault' });
					const badges = sheet.locator('[data-part="PlatformBadges"]');
					await expect(badges).toContainText('Only here');
					await badges.getByRole('button', { name: 'iOS', exact: true }).click();
					await expect(sheet).toHaveCount(0);
					await page
						.getByRole('group', { name: 'Project sections' })
						.getByRole('button', { name: 'Pages', exact: true })
						.click();
					await expect(page.getByRole('button', { name: /Home and navigation/ })).toBeVisible();
				}
				if (slug === 'home') await publishHome(page, image, captures, directory!);
			}
		}
		expect([...bypasses]).toEqual([]);
		for (const source of checks.sources) expect(sources.has(source), source).toBe(true);
		for (const [slug, pictures] of reviews) await checkCatalogReview(slug, pictures);
		catalog.finish(
			pages.flatMap((slug) => Object.keys(sizes).map((view) => slug + '-' + view + '.png')).sort()
		);
	});
});

// Keep the default browser policy here. Playwright's service worker blocker
// accesses navigator.serviceWorker in every frame, including opaque sandboxes.
for (const [device, viewport] of Object.entries(sizes)) {
	test(checks.preview.name + ' on ' + device, async ({ page }) => {
		await page.setViewportSize(viewport);
		const messages = await importedProject(page, checks.preview.comment);
		await page.goto('/');
		await checkInteractions(page, checks.preview.steps);
		expect(messages).toHaveLength(checks.preview.writes);
	});
}

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { hubHomeFixture } from './hub-home-fixture';
import { homeClock } from './hub-home-fixture-data';
import { ada } from './hosted-fixture';
import { catalogCapture } from './hub-home-capture';

const directory = process.env.HUB_CATALOG_CAPTURE_DIR;
const sizes = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 768, height: 1024 },
	phone: { width: 390, height: 844 }
};
const pages = [
	'home',
	'tasks',
	'reminders',
	'agents',
	'projects',
	'prototype',
	'plans',
	'vault',
	'settings',
	'signin'
];
const account = {
	currentDeviceId: 'Phone',
	devices: ['Phone', 'Laptop'].map((name) => ({
		id: name,
		name,
		lastSeenAt: new Date(homeClock).toISOString()
	}))
};
const reminder = {
	itemId: 'demo',
	title: 'Review the sample release',
	project: 'Atlas',
	group: 'work' as const,
	at: new Date(homeClock + 3600000).toISOString(),
	updatedAt: new Date(homeClock).toISOString(),
	repeats: null
};

async function fixture(page: Page, baseURL: string) {
	await page.route('**/*', (route) =>
		new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
	);
	await page.routeWebSocket(/.*/, (socket) => {
		if (new URL(socket.url()).host === new URL(baseURL).host) socket.connectToServer();
		else return socket.close();
	});
	await chooseTheme(page, 'dark');
	const { state, snapshot } = await hubHomeFixture(page, 'default');
	await page.route('**/api/account/devices', (route) => route.fulfill({ json: account }));
	state.actor = ada;
	snapshot.reminders = [reminder];
	// Work badges decorate cards. The decorated card must still open its original review.
	Object.assign(snapshot, {
		projectDirectory: [
			{
				name: 'harness',
				state: 'quiet',
				needsYou: 0,
				partWork: [{ id: 'HomePage', queued: 1, running: 0 }]
			}
		]
	});
	return { state, snapshot };
}

type Capture = { file: string; viewport: string; sha256: string; bytes: number };
async function publishHome(page: Page, home: Capture, previous: Capture[]) {
	const path = '/api/explore/screenshot/' + home.file;
	const body = readFileSync(join(directory!, home.file));
	await page.route('**' + path, (route) => route.fulfill({ contentType: 'image/png', body }));
	previous.push(home);
	const captures = previous.map((image) => ({
		...image,
		state: 'Default',
		path: '/api/explore/screenshot/' + image.file
	}));
	const row = {
		name: 'HomePage',
		kind: 'page',
		status: 'verified',
		usedBy: [],
		summary: 'Home dashboard',
		screenshots: Object.fromEntries(captures.map((image) => [image.viewport, image.path])),
		captures
	};
	await page.route('**/api/explore', (route) =>
		route.fulfill({ json: { pages: [row], components: [], factories: [] } })
	);
}

async function enter(page: Page, slug: string) {
	if (slug === 'prototype') {
		await page.getByText('Home Page', { exact: true }).click();
		await page.getByRole('button', { name: 'Open prototype' }).click();
		return page.locator('[data-harness-component="prototype-canvas"] img');
	}
	if (slug === 'signin') {
		await page.goto('/');
		return page
			.getByRole('main', { name: 'Sign in to Harness' })
			.getByRole('button', { name: 'Sign in with Google' });
	}
	// Load from the top after a modal so restored focus cannot scroll the next capture.
	if (['home', 'plans', 'settings'].includes(slug)) await page.goto('/?page=' + slug);
	else {
		const button = page.locator(
			slug === 'vault'
				? 'nav button[data-action="vault"]:visible'
				: 'nav button[data-page="' + slug + '"]:visible'
		);
		if (!(await button.count()))
			await page
				.getByRole('navigation', { name: 'Main tabs' })
				.getByText('More', { exact: true })
				.click();
		await button.click();
		if (slug === 'vault') return page.getByRole('region', { name: 'Vault requests' });
	}
	return contentMarker(page, slug);
}
async function contentMarker(page: Page, slug: string) {
	const shell = page.locator('.hs-shell[data-page="' + slug + '"]');
	await expect(shell).toBeVisible({ timeout: 30000 });
	const content = shell.locator('.hs-content');
	if (slug === 'projects') return content.getByRole('img', { name: 'Picture of Home Page' });
	if (slug === 'reminders') return content.getByText(reminder.title, { exact: true });
	if (slug === 'home')
		return content
			.getByRole('region', { name: 'Next reminders' })
			.getByText(reminder.title, { exact: true });
	if (slug === 'tasks')
		return content.locator('[data-harness-component="tasks-page"] .col:visible').first();
	if (slug === 'agents' || slug === 'plans')
		return content.locator('[data-harness-component="' + slug.slice(0, -1) + '-card"]').first();
	return content.locator('[data-harness-component="' + slug + '-page"]');
}

test.use({
	timezoneId: 'UTC',
	locale: 'en-US',
	deviceScaleFactor: 1,
	reducedMotion: 'reduce',
	serviceWorkers: 'block'
});
test.skip(!directory, 'Set HUB_CATALOG_CAPTURE_DIR to an empty output directory');
test('exports the dark Hub catalog with verified Home in Open prototype', async ({
	page,
	baseURL
}) => {
	test.setTimeout(180000);
	const { state, snapshot } = await fixture(page, baseURL!);
	const catalog = catalogCapture(directory!, {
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
				const options = page.locator('[data-harness-component="prototype-canvas"] [aria-pressed]');
				if (viewport === 'phone') {
					await expect(options).toHaveCount(3);
					const tops = await options.evaluateAll((buttons) =>
						buttons.map((button) => button.getBoundingClientRect().top)
					);
					expect(new Set(tops).size).toBe(1);
				}
			}
			await page.mouse.move(0, 0);
			await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
			await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
			await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
			const image = await catalog.save(page, slug, viewport, size);
			if (slug === 'home') await publishHome(page, image, captures);
		}
	}
	catalog.finish(
		pages.flatMap((slug) => Object.keys(sizes).map((view) => slug + '-' + view + '.png')).sort()
	);
});

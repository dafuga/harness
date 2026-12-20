import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { hubHomeFixture } from './hub-home-fixture';
import { homeClock } from './hub-home-fixture-data';
import { ada, atlas } from './hosted-fixture';
import { catalogCapture, catalogDirectory } from './hub-home-capture';

import contracts from '../../../reports/src/lib/projects-sessions/hub-home/hubContracts.json' with { type: 'json' };
import { listProjectPlatforms } from '../../src/lib/factories/PlatformsServerFactory';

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
	await page.route('**/api/computers', (route) =>
		route.fulfill({
			json: {
				ok: true,
				computers: [
					{
						id: 'work-mac',
						project: 'harness',
						status: 'online',
						mode: 'active',
						revision: 1,
						online: true,
						lastSeenAt: homeClock,
						load: { cpu: 34, memory: 49, disk: 51 },
						activeAgents: 1,
						activeTests: 0,
						testSlots: { used: 0, limit: 2 },
						testParts: [],
						timersOwned: []
					}
				]
			}
		})
	);
	await page.route('**/api/projects/*/apps', (route) =>
		route.fulfill({
			json: {
				projectId: atlas,
				revision: 'sample',
				environmentsInOrder: [
					{
						order: 0,
						environment: 'staging',
						address: 'https://staging.example.test/',
						version: 'v1.0',
						health: 'asleep',
						live: false,
						asleep: true,
						secureBrowser: true
					}
				]
			}
		})
	);
	await page.route('**/api/projects/' + atlas + '/comments?*', (route) =>
		route.fulfill({ json: { comments: [], replies: [] } })
	);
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
	const source = (name: string, kind: string) => ({
		name,
		kind,
		status: 'Source',
		usedBy: [],
		summary: ''
	});
	const pages = Object.values(contracts.pages).map(({ name }) =>
		name === 'Home' ? row : source(name.replace('Sign-in', 'SignIn') + 'Page', 'page')
	);
	const names = Object.keys(contracts.contracts);
	const components = names
		.filter((name) => !name.endsWith('Factory'))
		.map((name) => source(name, 'component'));
	const factories = names
		.filter((name) => name.endsWith('Factory'))
		.map((name) => source(name, 'factory'));
	await page.route('**/api/explore', (route) =>
		route.fulfill({ json: { pages, components, factories } })
	);
}

async function enterPlatforms(page: Page) {
	const tabs = page.getByRole('group', { name: 'Project sections' });
	await tabs.getByRole('button', { name: 'Platforms' }).click();
	const area = page.locator('[data-part="PlatformsPage"]');
	await expect(area.locator('[data-part="PlatformCard"]')).toHaveCount(6);
	const counts = page.locator('.page-contracts summary');
	await expect(counts).toContainText('34 components · 11 app factories · 20 server factories');
	await expect(page.locator('.proj-summary')).toHaveText('Harness runs on 5 platforms');
	await expect(area.getByRole('button', { name: '13 pages on iOS', exact: true })).toBeVisible();
	await expect(
		area.getByRole('button', { name: '49 components on Web', exact: true })
	).toBeVisible();
	await expect(area.getByText('What runs where', { exact: true })).toBeVisible();
	return area;
}
async function checkPlatforms(page: Page) {
	const area = page.locator('[data-part="PlatformsPage"]');
	const tabs = page.getByRole('group', { name: 'Project sections' });
	const counts = page.locator('.page-contracts summary');
	await area.getByRole('button', { name: '4 adapters on iOS' }).click();
	await area.getByRole('button', { name: 'Only here' }).click();
	await area.getByText('iPhone Vault', { exact: true }).click();
	const sheet = page.getByRole('dialog', { name: 'iPhone Vault' });
	const badges = sheet.locator('[data-part="PlatformBadges"]');
	await expect(badges).toContainText('Only here');
	await badges.getByRole('button', { name: 'iOS', exact: true }).click();
	await expect(sheet).toHaveCount(0);
	await tabs.getByRole('button', { name: 'Pages', exact: true }).click();
	await expect(counts).toContainText('35 components · 14 app factories · 23 server factories');
}

async function enter(page: Page, slug: string) {
	if (slug === 'platforms') return enterPlatforms(page);
	if (slug === 'app') {
		await page.goto('/?page=projects');
		await page.getByRole('button', { name: 'Harness · Shared', exact: true }).click();
		await page.locator('[data-action="open-app"]').click();
		return page.locator('[data-part="AppPage"]');
	}
	if (slug === 'prototype') {
		await page.getByText('Home Page', { exact: true }).click();
		await page
			.getByRole('dialog', { name: 'Home Page' })
			.getByRole('button', { name: 'Open prototype' })
			.click();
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
	if (slug === 'computers') return content.getByText('work-mac', { exact: true }).first();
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
			if (slug === 'home') await publishHome(page, image, captures);
		}
	}
	catalog.finish(
		pages.flatMap((slug) => Object.keys(sizes).map((view) => slug + '-' + view + '.png')).sort()
	);
});

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { expect, type Page } from '../../../../test/support/browserTest';
import { computersPageExampleRows } from '../../src/built/pages/HubComputersPage.sample';
import { listProjectPlatforms } from '../../src/lib/factories/PlatformsServerFactory';
import { fixture, publishHome } from '../e2e/hub-catalog-fixture';
import { enter } from '../e2e/hub-catalog-flow';

export async function prepare(
	page: Page,
	baseURL: string,
	viewport: string,
	mode: Parameters<typeof fixture>[2]
) {
	const { state } = await fixture(page, baseURL, mode);
	await page.route('**/api/explore/built/harness*', (route) =>
		route.fulfill({ json: { parts: [] } })
	);
	const projection = listProjectPlatforms({ projectId: 'harness', revision: 'sample' });
	if (!projection.ok) throw Error(projection.message);
	await page.route('**/api/projects/harness/platforms', (route) =>
		route.fulfill({ json: projection.data })
	);
	const directory = resolve(import.meta.dirname, '../../../../design-snapshots/2026-12-18-built');
	const file = 'home-' + viewport + '.png';
	const body = readFileSync(join(directory, file));
	await publishHome(
		page,
		{ file, viewport, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') },
		[],
		directory
	);
	return state;
}
export async function openPage(page: Page, slug: string) {
	if (!['home', 'plans', 'settings', 'app', 'signin'].includes(slug)) {
		await page.goto('/?page=home');
		await expect(page.locator('.hs-shell[data-page="home"]')).toBeVisible();
	}
	if (['prototype', 'platforms'].includes(slug))
		await expect(await enter(page, 'projects')).toBeVisible();
	const marker = await enter(page, slug);
	// The Hub can render Home directly inside the prototype instead of an image.
	const ready =
		slug === 'prototype'
			? marker.or(page.locator('[data-part="PrototypePage"] [data-part="HomePage"]')).first()
			: marker;
	await expect(ready).toBeVisible({ timeout: 15000 });
	await page.mouse.move(0, 0);
	await page.evaluate(async () => {
		await document.fonts.ready;
		window.scrollTo({ top: 0, behavior: 'instant' });
	});
}

export async function isolated(page: Page, name: string, state: string) {
	const origin = 'https://127.0.0.1:48761';
	await page.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.href === 'https://example.com/desktop.png')
			return route.fulfill({
				path: resolve(
					import.meta.dirname,
					'../../../../design-snapshots/2026-12-18-built/home-desktop.png'
				)
			});
		if (url.origin !== origin) return route.abort();
		if (url.pathname.startsWith('/api/'))
			return route.fulfill({
				json: { environmentsInOrder: [], scenes: [], voices: [], available: false }
			});
		if (url.pathname === '/')
			return route.fulfill({
				contentType: 'text/html',
				body: '<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><body><main style="padding:16px"></main><script type="module" src="/preview.js"></script></body></html>'
			});
		if (!/^\/(assets\/)?[\w.-]+\.(js|css|woff2)$/.test(url.pathname)) return route.abort();
		return route.fulfill({
			path: join(import.meta.dirname, '../../.cache/unit-preview', url.pathname)
		});
	});
	await page.clock.setFixedTime(new Date('2026-12-21T10:30:00Z'));
	await page.goto(origin + '/?state=' + state + '#' + name);
	await expect(page.locator('main[data-ready="' + name + '"]')).toBeAttached({ timeout: 2500 });
	if (state !== 'default' && ['CommentBadge', 'StepList'].includes(name)) {
		await expect(page.locator('main *:visible')).toHaveCount(0);
		return;
	}
	await expect(page.locator('main *:visible').first()).toBeVisible({ timeout: 1500 });
}

export async function showState(
	page: Page,
	route: string,
	state: string,
	baseURL: string,
	viewport: string
) {
	if (state === 'pool-status') {
		await prepare(page, baseURL, viewport, 'default');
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
							lastSeenAt: 1797811200000,
							load: { cpu: 34, memory: 49, disk: 51 },
							activeAgents: 0,
							activeTests: 2,
							testSlots: { used: 2, limit: 8 },
							timersOwned: [],
							testParts: [
								{
									id: 'Test pool a1b2c3',
									role: '1 browser / 1 Vitest / 1200 MiB RSS',
									status: '2 active / 8 slots'
								},
								{
									id: 'Last run',
									role: 'Pass 2026-12-21T06:00:00Z in 870 ms',
									status: 'Harness test'
								},
								{ id: 'Branch main', role: 'Passed a1b2c3', status: 'Current' },
								{ id: 'Branch feature', role: 'Never tested', status: 'Untested f1e2d3' }
							]
						}
					]
				}
			})
		);
		await openPage(page, 'computers');
		await expect(page.getByText(/1200 MiB RSS/).first()).toBeVisible();
		await expect(page.getByText(/Untested f1e2d3/).first()).toBeVisible();
		return;
	}
	if (route === 'computers' && ['default', 'empty', 'loading', 'unavailable'].includes(state)) {
		await prepare(page, baseURL, viewport, 'default');
		await page.route('**/api/computers', (routeReq) => {
			if (state === 'loading') return new Promise(() => {});
			if (state === 'empty') return routeReq.fulfill({ json: { ok: true, computers: [] } });
			if (state === 'unavailable')
				return routeReq.fulfill({
					status: 500,
					json: { ok: false, code: 'COMPUTER_OFFLINE', error: 'The main Mac is not answering.' }
				});
			return routeReq.fulfill({ json: { ok: true, computers: computersPageExampleRows } });
		});
		await page.goto('/?page=computers');
		await expect(page.locator('[data-part="ComputersPage"]')).toBeVisible({ timeout: 15000 });
		if (state === 'default')
			await expect(page.getByText('daniel-primary-mbp').first()).toBeVisible();
		if (state === 'empty') await expect(page.getByText('No computers yet').first()).toBeVisible();
		if (state === 'loading')
			await expect(page.getByText('Loading computers…').first()).toBeVisible();
		if (state === 'unavailable')
			await expect(page.getByText('This page could not load').first()).toBeVisible();
		await page.mouse.move(0, 0);
		await page.evaluate(async () => {
			await document.fonts.ready;
			window.scrollTo({ top: 0, behavior: 'instant' });
		});
		return;
	}
	if (!['default', 'empty', 'loading', 'busy', 'unavailable'].includes(state))
		throw Error('No fixture for ' + state);
	const actor = await prepare(page, baseURL, viewport, state as Parameters<typeof fixture>[2]);
	actor.signedIn = route !== 'signin';
	if (state === 'default' || route === 'signin') return openPage(page, route);
	await page.goto('/?page=' + route);
	await expect(page.locator('.hs-shell[data-page="' + route + '"]')).toBeVisible();
	if (route === 'tasks') {
		if (state === 'loading' || state === 'unavailable')
			await expect(page.locator('[data-part=TaskBoard]')).toBeVisible();
		else if (state === 'empty')
			await expect(page.locator('[data-harness-component="task-board"] .empty')).toHaveCount(6);
		else await expect(page.getByRole('region', { name: 'Needs you' })).toBeVisible();
	}
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
}

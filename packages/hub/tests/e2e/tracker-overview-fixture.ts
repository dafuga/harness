import type { Page, TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '../../../../test/support/browserTest';
import type { ScenarioManifest } from '../../../../src/core/unitTypes';
import { buildStamp } from '../../../../src/utils/buildStamp';
import { recordCapture } from '../../../../src/utils/reports-media/record-capture/recordCapture';
import { pageWorkload } from '../../../desktop/tests/e2e/page-workload';
import { ada, hostedFixture, type HostedState } from './hosted-fixture';
import type { OverviewControl, OverviewMode, Viewport } from './tracker-overview-fixture.types';
import { syntheticOverview } from './tracker-overview-fixture-data';
export { syntheticOverview } from './tracker-overview-fixture-data';
export type {
	OverviewCall,
	OverviewControl,
	OverviewMode,
	Viewport
} from './tracker-overview-fixture.types';

/** A second, signed-in account that the tracker does not name as owner. Synthetic. */
export const grace = {
	id: 'google:grace',
	email: 'grace@example.invalid',
	name: 'Grace Example',
	emailVerified: true
};

function answer(control: OverviewControl, state: HostedState): { status: number; json: unknown } {
	if (!state.signedIn) return { status: 401, json: { error: 'session-required' } };
	const owner = state.actor.id === ada.id;
	if (!owner || control.mode === 'denied')
		return { status: 403, json: { error: 'owner-required' } };
	if (control.mode === 'unavailable') return { status: 503, json: { status: 'unavailable' } };
	if (control.mode === 'empty') {
		return { status: 200, json: { status: 'ready', projects: [], machines: [], liveSessions: 0 } };
	}
	return { status: 200, json: syntheticOverview() };
}

/**
 * The hosted fixture for the signed-in Hub, with the owner endpoint answered for this page only.
 * The owner route is registered after the shared fixture, so it takes this one address and
 * every other answer stays as the shared fixture gives it.
 */
export async function overviewFixture(
	page: Page,
	mode: OverviewMode = 'ready',
	options: Partial<HostedState> = {}
) {
	const state = await hostedFixture(page, options);
	let open = () => {};
	const held = new Promise<void>((resolve) => {
		open = resolve;
	});
	const overview: OverviewControl = { mode, calls: [], release: () => open() };
	await page.route('https://example.test/dashboard.png', (route) =>
		route.fulfill({
			path: fileURLToPath(new URL('../../static/icons/harness-192.png', import.meta.url))
		})
	);
	await page.route('**/api/tracker-overview/deliveries?project=*', (route) =>
		route.fulfill({ json: { deliveries: [], cursor: null } })
	);
	await page.route('**/api/tracker-overview', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		overview.calls.push({ method: request.method(), path: url.pathname, query: url.search });
		if (overview.mode === 'held') await held;
		const found = answer(overview, state);
		return route.fulfill({
			status: found.status,
			contentType: 'application/json',
			body: JSON.stringify(found.json)
		});
	});
	return { state, overview };
}

const scenario = JSON.parse(
	readFileSync(
		join(import.meta.dirname, '../../../../specification/scenarios/project-overview-hub-page.json'),
		'utf8'
	)
) as ScenarioManifest;

export const viewports: Viewport[] = [
	{ id: 'desktop', width: 1440, height: 900 },
	{ id: 'tablet', width: 920, height: 800 },
	{ id: 'mobile', width: 390, height: 844 }
];

export function refusal(
	browserErrors: { expectError(error: object): void },
	origin: string,
	answer: { status: number; text: string; reason: string },
	loads = 1
) {
	for (let load = 0; load < loads; load++) {
		browserErrors.expectError({
			type: 'console',
			message: `Failed to load resource: the server responded with a status of ${answer.status} (${answer.text})`,
			source: new URL('/api/tracker-overview', origin).href,
			reason: answer.reason
		});
	}
}

export async function open(page: Page, viewport: Viewport, path = '/tracker-overview') {
	await page.setViewportSize({ width: viewport.width, height: viewport.height });
	await page.goto(path);
}

async function buildOf(page: Page): Promise<string> {
	const stamp = await page.locator('meta[name="harness-build"]').getAttribute('content');
	const buildId = buildStamp(stamp ?? undefined);
	if (process.env.HARNESS_VERIFY === '1') {
		expect(buildId, 'The compiled Hub page must carry its build identity').toBeTruthy();
		expect(process.env.HARNESS_VERIFY_REVISION).toMatch(/^[a-f0-9]{40}$/);
	}
	return buildId ?? 'unstamped';
}

export async function capture(page: Page, testInfo: TestInfo, state: string, viewport: Viewport) {
	await page.evaluate(() => document.fonts.ready);
	await page
		.locator('.tracker-planning-image')
		.evaluateAll((images) =>
			Promise.all(images.map((image) => (image as HTMLImageElement).decode()))
		);
	const buildId = await buildOf(page);
	const body = await page.screenshot({ animations: 'disabled', caret: 'hide' });
	await testInfo.attach(`${state}-${viewport.id}.png`, { body, contentType: 'image/png' });
	recordCapture(
		{
			evidence: 'hub-overview-screens',
			kind: 'screenshot',
			state,
			viewport: viewport.id,
			file: `hub-tracker-overview-${state}-${viewport.id}.png`,
			mediaType: 'image/png',
			provenance: 'actual-capture',
			server: { buildId, revision: process.env.HARNESS_VERIFY_REVISION ?? '' },
			note: 'Actual compiled Hub page over synthetic tracker records; no live tracker read.'
		},
		body
	);
	await pageWorkload(page, scenario, { state, name: viewport.id, viewport: viewport.id, buildId });
}

const expectOverview = expect.configure({ timeout: 25_000 });

/** Fitted: no horizontal document scroll, and no card edge past the viewport's right side. */
export async function expectFitted(page: Page) {
	const fit = await page.evaluate(() => ({
		scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
		past: [...document.querySelectorAll('.po-card')].filter(
			(card) => card.getBoundingClientRect().right > innerWidth
		).length
	}));
	expectOverview(fit).toEqual({ scroll: 0, past: 0 });
}

export async function expectOverviewDeliveries(page: Page, testInfo: TestInfo) {
	await overviewFixture(page);
	const project = 'synthetic-sync';
	const video = (id: string, title: string, at: string, stage: string) => ({
		id,
		project,
		title,
		at,
		stage,
		sha256: 'a'.repeat(64),
		durationSeconds: 24
	});
	await page.route('**/api/tracker-overview/deliveries?project=synthetic-sync', (route) =>
		route.fulfill({
			json: {
				deliveries: [
					video('testrelease', 'Release to live', '2026-11-28T10:15:00.000Z', 'live'),
					video('testpreview', 'Preview on staging', '2026-11-27T10:15:00.000Z', 'staging')
				],
				cursor: null
			}
		})
	);
	await page.route('**/api/tracker-overview/deliveries?item=*', (route) =>
		route.fulfill({ status: 204 })
	);
	await page.goto('/tracker-overview?project=synthetic-sync');
	await expectOverview(
		page.getByRole('heading', { name: project, exact: true, level: 1 })
	).toBeVisible();
	if (process.env.HEADLESS_RUN_ARTIFACTS)
		await page.screenshot({
			path:
				process.env.HEADLESS_RUN_ARTIFACTS + '/project-overview-' + testInfo.project.name + '.png'
		});
	const section = page.getByRole('region', { name: 'Delivered features' });
	await expectOverview(section.getByRole('heading', { level: 3 })).toHaveText(
		['Release to live', 'Preview on staging'],
		{ timeout: 5000 }
	);
	await expectOverview(section.locator('video[controls]')).toHaveCount(2);
	await expectOverview(section.locator('time').first()).toHaveAttribute(
		'datetime',
		'2026-11-28T10:15:00.000Z'
	);
	await expectOverview(section.getByText('Live', { exact: true })).toBeVisible();
}

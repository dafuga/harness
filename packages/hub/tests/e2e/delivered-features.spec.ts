import { createHash } from 'node:crypto';
import type { Locator, Page, Route, TestInfo } from '@playwright/test';
import { expect, test } from '../../../../test/support/browserTest';
import { buildStamp } from '../../../../src/utils/buildStamp';
import {
	evidenceRequested,
	recordCapture
} from '../../../../src/utils/reports-media/record-capture/recordCapture';
import { overviewFixture, viewports } from './tracker-overview-fixture';

const project = 'synthetic-sync';
// Synthetic VP9 receipt video at the contract's minimum duration.
const clip = Buffer.from(
	'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAIiEU2bdLpNu4tTq4QVSalmU6yB' +
		'oU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEzTbuMU6uEHFO7a1OsggIM7AEAAAAAAABZAAAAAAAAAAAAAAAA' +
		'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
		'AAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjMuMS4xMDJXQYxMYXZmNjMuMS4xMDJEiYhA04gAAAAAABZU' +
		'rmvYrgEAAAAAAABP14EBc8WIq6Z3dzeUU1mcgQAitZyDdW5kiIEAhoVWX1ZQOYOBASPjg4UCVAvkAOCQsIFguoE2' +
		'moECVbCEVbmBAVXugQDsAQAAAAAAAAIAABJUw2f+c3OfY8CAZ8iZRaOHRU5DT0RFUkSHjExhdmY2My4xLjEwMnNz' +
		'2WPAi2PFiKumd3c3lFNZZ8ikRaOHRU5DT0RFUkSHl0xhdmM2My4xLjEwMiBsaWJ2cHgtdnA5Z8ihRaOIRFVSQVRJ' +
		'T05Eh5MwMDowMDoyMC4wMDAwMDAwMDAAH0O2dbLngQCjrYEAAICCSYNCAAXwA1YAOCQcGEoAADBgAABpAf//sFxf' +
		'///yYP///9kJ1GKYAB9DtnWa54InEKOUgQAAAIYAQJKcAFAAAANgAABY9gAcU7trkbuPs4EAt4r3gQHxggG28IED',
	'base64'
);
const pageOne = {
	deliveries: [
		{
			id: 'testrelease',
			project,
			title: 'Mock release',
			stage: 'live',
			at: '2026-11-28T10:15:00.000Z',
			sha256: createHash('sha256').update(clip).digest('hex'),
			durationSeconds: 20
		}
	],
	cursor: 'cursor-page-two'
};
async function capture(page: Page, info: TestInfo, state: string, viewport: string) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		const delivery = document.querySelector('[data-harness-component="delivered-features"]');
		const images = [...(delivery?.querySelectorAll('img') ?? [])].filter(
			(image) => image.getClientRects().length > 0
		);
		await Promise.all(images.map((image) => image.decode()));
		if (images.some((image) => !image.complete || !image.naturalWidth || !image.naturalHeight))
			throw new Error('A delivery image is still loading.');
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(resolve))
		);
	});
	const screenshot = await page.screenshot({
		fullPage: true,
		animations: 'disabled',
		caret: 'hide',
		scale: 'css'
	});
	await info.attach(`${state}-${viewport}.png`, { body: screenshot, contentType: 'image/png' });
	const scheme = state.endsWith('-dark') ? 'dark' : 'light';
	await expect(page.getByRole('region', { name: 'Delivered features' })).toHaveCSS(
		'color-scheme',
		scheme
	);
	if (!evidenceRequested()) return;
	const stamp = await page.locator('meta[name="harness-build"]').getAttribute('content');
	const buildId = buildStamp(stamp ?? undefined);
	const revision = process.env.HARNESS_VERIFY_REVISION;
	if (!buildId || !revision) throw new Error('Delivery captures need a stamped Hub build.');
	recordCapture(
		{
			evidence: 'delivery-screen',
			kind: 'screenshot',
			state,
			viewport,
			file: `delivered-features-${state}-${viewport}.png`,
			mediaType: 'image/png',
			provenance: 'actual-capture',
			server: { buildId, revision },
			note: 'MOCK synthetic delivery and local video fixture; no live account or tracker calls.'
		},
		screenshot
	);
}
async function mockBadge(page: Page) {
	await page.addInitScript(() => {
		document.addEventListener('DOMContentLoaded', () => {
			const badge = document.createElement('strong');
			badge.textContent = 'MOCK';
			badge.style.cssText =
				'position:fixed;right:16px;bottom:16px;z-index:999999;padding:8px 14px;border-radius:6px;background:#231751;color:#fff;font:600 14px system-ui';
			document.body.append(badge);
		});
	});
}
async function readyVideo(section: Locator, count: number) {
	const videos = section.locator('video:visible');
	await expect(videos).toHaveCount(count);
	await videos.evaluateAll((elements) =>
		elements.forEach((element) => {
			(element as HTMLVideoElement).preload = 'auto';
			(element as HTMLVideoElement).muted = true;
		})
	);
	for (let index = 0; index < count; index += 1) {
		const video = videos.nth(index);
		await expect(video).toBeVisible();
		await expect
			.poll(() =>
				video.evaluate(
					(element: HTMLVideoElement) =>
						element.readyState >= 2 && element.videoWidth > 0 && element.videoHeight > 0
				)
			)
			.toBe(true);
		await video.scrollIntoViewIfNeeded();
		await video.evaluate(
			(element: HTMLVideoElement) =>
				new Promise<void>((resolve) => {
					element.addEventListener('seeked', () => resolve(), { once: true });
					const midpoint = element.duration / 2;
					element.currentTime = element.currentTime === midpoint ? 0 : midpoint;
				})
		);
	}
	await section.page().evaluate(() => window.scrollTo(0, 0));
}
for (const viewport of viewports) {
	for (const scheme of ['light', 'dark'] as const) {
		test(`delivery states at ${viewport.id} in ${scheme} mode`, async ({ page }, testInfo) => {
			await overviewFixture(page);
			await mockBadge(page);
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
			let phase: 'held' | 'list' | 'invalid' | 'retry' = 'held';
			let releaseHeld!: () => void;
			let heldRoute: Route | undefined;
			let notifyIntercepted!: () => void;
			const intercepted = new Promise<void>((resolve) => (notifyIntercepted = resolve));
			const held = new Promise<void>((resolve) => (releaseHeld = resolve));
			const requests: string[] = [];
			await page.route('**/api/tracker-overview/deliveries?*', async (route) => {
				const url = new URL(route.request().url());
				if (url.searchParams.has('item'))
					return route.fulfill({ status: 200, contentType: 'video/webm', body: clip });
				if (url.searchParams.get('project') !== project) return route.fallback();
				requests.push(url.search);
				if (phase === 'held') {
					heldRoute = route;
					notifyIntercepted();
					await held;
					return;
				}
				if (phase === 'invalid')
					return route.fulfill({
						status: 200,
						contentType: 'application/json',
						body: '{"bad":true}'
					});
				if (phase === 'retry') return route.fulfill({ json: { deliveries: [], cursor: null } });
				if (url.searchParams.has('cursor'))
					return route.fulfill({
						json: {
							deliveries: [
								{ ...pageOne.deliveries[0], id: 'testreleasetwo', title: 'Mock follow-up' }
							],
							cursor: null
						}
					});
				return route.fulfill({ json: pageOne });
			});
			const path = `/tracker-overview?project=${project}`;
			const suffix = scheme === 'dark' ? '-dark' : '';
			const section = page.getByRole('region', { name: 'Delivered features' });
			try {
				await page.goto(path);
				await expect(page.getByText('MOCK', { exact: true })).toBeVisible();
				await expect(section.getByText('Loading delivery videos…')).toBeVisible();
				await intercepted;
				await capture(page, testInfo, `loading${suffix}`, viewport.id);
			} finally {
				if (heldRoute) {
					await heldRoute.fulfill({ json: { deliveries: [], cursor: null } });
					releaseHeld();
				}
			}
			await expect(section.getByText('No delivery videos yet.')).toBeVisible();
			await capture(page, testInfo, `empty${suffix}`, viewport.id);
			phase = 'list';
			await page.reload();
			await expect(section.getByRole('heading', { name: 'Mock release' })).toBeVisible();
			await expect(section.getByText('Live', { exact: true })).toBeVisible();
			await expect(section.getByRole('button', { name: 'Show more' })).toBeVisible();
			await readyVideo(section, 1);
			await capture(page, testInfo, `default${suffix}`, viewport.id);
			await section.getByRole('button', { name: 'Show more' }).click();
			await expect
				.poll(() => new URLSearchParams(requests.at(-1)).get('cursor'))
				.toBe(pageOne.cursor);
			await expect(section.getByRole('heading', { level: 3 })).toHaveText([
				'Mock release',
				'Mock follow-up'
			]);
			await expect(section.getByRole('button', { name: 'Show more' })).toHaveCount(0);
			await readyVideo(section, 2);
			await capture(page, testInfo, `more${suffix}`, viewport.id);
			phase = 'invalid';
			await page.reload();
			await expect(section.getByText('Delivery videos are unavailable.')).toBeVisible();
			await expect(section.getByRole('button', { name: 'Try again' })).toBeVisible();
			await capture(page, testInfo, `retry${suffix}`, viewport.id);
			phase = 'retry';
			await section.getByRole('button', { name: 'Try again' }).click();
			await expect(section.getByText('Delivery videos are unavailable.')).toHaveCount(0);
			await expect(section.getByRole('button', { name: 'Try again' })).toHaveCount(0);
			await expect(section.getByText('No delivery videos yet.')).toBeVisible();
			expect(requests).toHaveLength(5);
		});
	}
}

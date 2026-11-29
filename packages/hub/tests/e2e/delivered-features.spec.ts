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
// Synthetic 20-second VP9 clip with consecutive frames for playback proof.
const clip = Buffer.from(
	'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAWGEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggEiTbuMU6uEHFO7a1OsggVw7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
		'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiEDTiAAAAAAAFlSua9euAQAAAAAAAE7XgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhB3NZQDgkLCBYLqBNpqBAlWwhFW5gQ' +
		'FV7oEA7AEAAAAAAAACAAASVMNn1HNz0WPAi2PFiAAAAAAAAAABZ8icRaOHRU5DT0RFUkSHj0xhdmMgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MjAuMDAwMDAwMDAwAB9DtnVBU+eBAKPygQAAgIJJg0IABfADVgg4JBwYeAAAcHyxAkmgAAB3sD/QA3Mn/+xCD/pggHhdB' +
		'Y2EiRCBY6NUqxLqVnAYB2cyTTeyP9HM8Cn16Rw8TvqJw04AACA4ng4EoCi5z2FOF94VJ8nX/IDXxFT9VRZ6Q1F0wQgAo5SBAfQAhgBAkpwQUwAAAyAAAFj2AKOUgQPoAIYAQJKcEFHgAAMgAABY9gCjlIEF3ACGAECSnBBTAAADIAAAWPYAo5SBB9AAhgBAkpwQUIAAAyAAAFj2AKOUgQnE' +
		'AIYAQJKcEFMAAAMgAABY9gCjlIELuACGAECSnBBR4AADIAAAWPYAo5SBDawAhgBAkpwQUwAAAyAAAFj2AKOUgQ+gAIYAQJKcEE3gAAMgAABY9gCjlIERlACGAECSnBBTAAADIAAAWPYAo5SBE4gAhgDAkpwQTeAAAyAAAFj2AB9DtnVA9ueCFXyjlIEAAACGAECSnBBTAAADIAAAWPYAo5S' +
		'BAfQAhgBAkpwQUIAAAyAAAFj2AKOUgQPoAIYAQJKcEFMAAAMgAABY9gCjlIEF3ACGAECSnBBR4AADIAAAWPYAo5SBB9AAhgBAkpwQUwAAAyAAAFj2AKOUgQnEAIYAQJKcEE3gAAMgAABY9gCjlIELuACGAECSnBBTAAADIAAAWPYAo5SBDawAhgBAkpwQUeAAAyAAAFj2AKOUgQ+gAIYAQJ' +
		'KcEFMAAAMgAABY9gCjlIERlACGAMCSnBBN4AADIAAAWPYAo5SBE4gAhgBAkpwQUwAAAyAAAFj2AB9DtnVA9ueCKvijlIEAAACGAECSnBBR4AADIAAAWPYAo5SBAfQAhgBAkpwQUwAAAyAAAFj2AKOUgQPoAIYAQJKcEE3gAAMgAABY9gCjlIEF3ACGAECSnBBTAAADIAAAWPYAo5SBB9AAh' +
		'gBAkpwQUeAAAyAAAFj2AKOUgQnEAIYAQJKcEFMAAAMgAABY9gCjlIELuACGAECSnBBQgAADIAAAWPYAo5SBDawAhgBAkpwQUwAAAyAAAFj2AKOUgQ+gAIYAwJKcEE3gAAMgAABY9gCjlIERlACGAECSnBBTAAADIAAAWPYAo5SBE4gAhgBAkpwQTeAAAyAAAFj2AB9DtnVAnueCQHSjlIEA' +
		'AACGAECSnBBTAAADIAAAWPYAo5SBAfQAhgBAkpwQUeAAAyAAAFj2AKOUgQPoAIYAQJKcEFMAAAMgAABY9gCjlIEF3ACGAECSnBBQgAADIAAAWPYAo5SBB9AAhgBAkpwQUwAAAyAAAFj2AKOUgQnEAIYAQJKcEFHgAAMgAABY9gCjlIELuACGAECSnBBTAAADIAAAWPYAHFO7a5G7j7OBALe' +
		'K94EB8YIBe/CBAw==',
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
			requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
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
			document.body.appendChild(badge);
		});
	});
}
async function readyVideo(section: Locator, count: number) {
	const videos = section.locator('video:visible');
	await expect(videos).toHaveCount(count);
	for (let index = 0; index < count; index += 1) {
		const video = videos.nth(index);
		await expect(video).toBeVisible();
		await video.scrollIntoViewIfNeeded();
		await video.evaluate(async (element: HTMLVideoElement) => {
			const rendered = new Promise<void>((resolve) =>
				element.requestVideoFrameCallback(() => resolve())
			);
			await element.play();
			await rendered;
			element.pause();
		});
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

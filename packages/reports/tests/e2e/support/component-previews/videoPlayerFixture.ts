import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator, Page, Route } from '@playwright/test';
import { mediaResponse } from '../../../../src/utils/development-tooling/mediaResponse';

let retained: { mediaType: string; data: number[] } | undefined;

/** Generated player test pattern; never admitted as recorded application evidence. */
export function videoPlayerFixture(file: string) {
	if (file !== 'video-player-fixture.mp4') return undefined;
	if (!retained) {
		const directory = mkdtempSync(join(tmpdir(), 'harness-video-player-'));
		const file = join(directory, 'fixture.mp4');
		try {
			execFileSync(
				'ffmpeg',
				[
					'-hide_banner',
					'-loglevel',
					'error',
					'-f',
					'lavfi',
					'-i',
					'testsrc2=size=160x120:rate=30:duration=1',
					'-an',
					'-c:v',
					'libx264',
					'-threads',
					'1',
					'-pix_fmt',
					'yuv420p',
					'-movflags',
					'+faststart',
					'-f',
					'mp4',
					file
				],
				{ timeout: 5000, maxBuffer: 2 * 1024 * 1024 }
			);
			retained = { mediaType: 'video/mp4', data: [...readFileSync(file)] };
		} finally {
			rmSync(directory, { recursive: true, force: true });
		}
	}
	return retained;
}

/** Serve the player's bytes with the application's real range-response behavior. */
export async function serveVideoPlayerFixture(route: Route) {
	const fixture = videoPlayerFixture('video-player-fixture.mp4')!;
	return serveMp4(route, Buffer.from(fixture.data));
}

async function serveMp4(route: Route, bytes: Buffer) {
	const response = mediaResponse(bytes, 'video/mp4', route.request().headers().range);
	return route.fulfill({
		status: response.status,
		headers: Object.fromEntries(response.headers),
		body: Buffer.from(await response.arrayBuffer())
	});
}

let retainedFrame: Buffer | undefined;
/** One real decoded frame of the synthetic30fps player fixture, never application evidence. */
export async function serveVideoPlayerFrameFixture(route: Route) {
	if (!retainedFrame)
		retainedFrame = execFileSync(
			'ffmpeg',
			[
				'-hide_banner',
				'-loglevel',
				'error',
				'-threads',
				'1',
				'-i',
				'pipe:0',
				'-vf',
				'select=not(n-5)',
				'-frames:v',
				'1',
				'-threads',
				'1',
				'-f',
				'image2pipe',
				'-c:v',
				'png',
				'pipe:1'
			],
			{
				input: Buffer.from(videoPlayerFixture('video-player-fixture.mp4')!.data),
				timeout: 5000,
				maxBuffer: 2 * 1024 ** 2
			}
		);
	return route.fulfill({ contentType: 'image/png', body: retainedFrame });
}

/** Show a real Hub render with sample data, separate from player timing test patterns. */
export async function routeDeliveryFrame(page: Page, render: (source: Page) => Promise<Locator>) {
	const source = await page.context().newPage();
	try {
		await source.setViewportSize({ width: 960, height: 540 });
		const root = await render(source);
		await source.evaluate(async () => {
			await document.fonts.ready;
		});
		await root.scrollIntoViewIfNeeded();
		const bounds = await root.boundingBox();
		if (!bounds) throw new Error('Missing projects preview');
		const frame = await source.screenshot({
			fullPage: true,
			clip: { ...bounds, height: Math.min(bounds.height, 540) },
			animations: 'disabled',
			caret: 'hide'
		});
		const bytes = execFileSync(
			'ffmpeg',
			[
				'-loglevel',
				'error',
				'-framerate',
				'1',
				'-i',
				'pipe:0',
				'-vf',
				'scale=960:-2,tpad=stop_mode=clone:stop_duration=23',
				'-t',
				'24',
				'-an',
				'-c:v',
				'libx264',
				'-threads',
				'1',
				'-pix_fmt',
				'yuv420p',
				'-movflags',
				'frag_keyframe+empty_moov',
				'-f',
				'mp4',
				'pipe:1'
			],
			{ input: frame, timeout: 10000 }
		);
		await page.route('**/api/tracker-overview/deliveries?item=*', (route) =>
			serveMp4(route, bytes)
		);
	} finally {
		await source.close();
	}
}

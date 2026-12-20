import type { Locator } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { buildStamp } from '../../../../src/utils/buildStamp';
import {
	evidenceRequested,
	recordCapture
} from '../../../../src/utils/reports-media/record-capture/recordCapture';
import { expect, type Page } from '../../../../test/support/browserTest';
import type { CapturePosition } from './hub-home-fixture.types';

export async function fullDialog(page: Page, position: CapturePosition, screen: string) {
	const [id, scheme, state] = position;
	if (
		process.env.TAKE_SCREENSHOT !== 'true' ||
		state !== 'default' ||
		scheme !== 'dark' ||
		!['phone', 'laptop'].includes(id)
	)
		return;
	const viewport = page.viewportSize()!;
	const height = await page.getByRole('dialog').evaluate((element) => {
		const body = element.querySelector('.hh-dialog-body')!;
		const chrome = element.clientHeight - body.clientHeight;
		return body.scrollHeight + chrome;
	});
	await page.setViewportSize({
		width: viewport.width,
		height: Math.max(viewport.height, height + (id === 'phone' ? 0 : 84))
	});
	try {
		await capture(page, position, screen, true);
	} finally {
		await page.setViewportSize(viewport);
	}
}

async function waitForPaint(page: Page) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(Array.from(document.images, (image) => image.decode()));
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
		);
	});
}

export async function capture(page: Page, position: CapturePosition, screen: string, full = false) {
	const [size, scheme, state] = position;
	const registryCapture = screen === 'root' && scheme === 'dark' && evidenceRequested();
	if (process.env.TAKE_SCREENSHOT !== 'true' && !registryCapture) return;
	await waitForPaint(page);
	const options = { fullPage: screen === 'root', animations: 'disabled', caret: 'hide' } as const;
	if (registryCapture) await recordHome(page, position, options);
	if (process.env.TAKE_SCREENSHOT === 'true') {
		const directory = join(process.env.SCREENSHOT_DIR ?? '/tmp/harness-hub-home', size);
		mkdirSync(directory, { recursive: true });
		await page.screenshot({
			...options,
			path: join(directory, `${screen}--${state}--${scheme}${full ? '--full' : ''}.png`)
		});
	}
}

async function recordHome(
	page: Page,
	[size, , state]: CapturePosition,
	options: { fullPage: boolean; animations: 'disabled'; caret: 'hide' }
) {
	const stamp = await page.locator('meta[name="harness-build"]').getAttribute('content');
	const buildId = buildStamp(stamp ?? undefined);
	const revision = process.env.HARNESS_VERIFY_REVISION;
	if (!buildId || !revision) throw new Error('Hub home captures need the verified build stamp.');
	recordCapture(
		{
			evidence: 'home-screen',
			kind: 'screenshot',
			state,
			viewport: size,
			file: `hub-home-${state}-${size}.png`,
			mediaType: 'image/png',
			provenance: 'actual-capture',
			server: { buildId, revision }
		},
		await page.screenshot(options)
	);
}
export async function captureNeedsYou(page: Page, name: string, target: Page | Locator = page) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const directory = process.env.SCREENSHOT_DIR ?? 'test-results/needs-you';
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(Array.from(document.images, (image) => image.decode()));
	});
	await target.screenshot({
		path: `${directory}/${process.env.SCREENSHOT_LABEL ?? 'current'}-${name}.png`,
		animations: 'disabled'
	});
}

export async function captureHomeTop(page: Page, path: string) {
	if (process.env.TAKE_SCREENSHOT === 'true') {
		await page.evaluate(() => document.fonts.ready.then(() => {}));
		await page.screenshot({ path: path });
	}
}

// Playwright workers don't inherit the CLI selectors. Read the focused suite that TestFactory
// mounted in the guest, so a regular release run never exports a catalog by accident.
export function catalogDirectory(env = process.env) {
	if (env.HUB_CATALOG_CAPTURE_DIR) return env.HUB_CATALOG_CAPTURE_DIR;
	const config = env.HARNESS_E2E_CONFIG;
	const artifacts = env.HEADLESS_RUN_ARTIFACTS;
	if (
		env.HARNESS_E2E_SUITE !== 'hub-web' ||
		!config ||
		!artifacts ||
		dirname(config) !== artifacts ||
		!/^harness-e2e-[a-z0-9-]+\.json$/.test(basename(config))
	)
		return;
	const args = JSON.parse(readFileSync(config, 'utf8')).suites['hub-web'].command;
	if (Array.isArray(args) && args.includes('tests/e2e/hub-catalog.spec.ts'))
		return join(artifacts, 'hub-catalog');
}

function catalogSource() {
	const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
	const revision = git('rev-parse', 'HEAD');
	const changes = git('status', '--porcelain', '--untracked-files=all', ':/');
	if (changes) {
		const paths = changes
			.split('\n')
			.slice(0, 4)
			.map((line) => {
				const relative = line.trim().replace(/^[A-Z?]{1,2} +/, '');
				return /^(?:packages|src|output|test|\.harness)\/[\w./-]+$/.test(relative)
					? relative.slice(0, 120)
					: '[other file]';
			});
		throw new Error(
			'Capture from a clean checkout into a separate temporary directory. Changed paths: ' +
				paths.join(', ')
		);
	}
	return { revision, tree: git('rev-parse', revision + '^{tree}') };
}

async function catalogPng(page: Page, size: { width: number; height: number }) {
	await waitForPaint(page);
	const png = await page.screenshot({ animations: 'disabled', caret: 'hide', scale: 'css' });
	const decoded = await page.evaluate(async (encoded) => {
		const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
		const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
		const { width, height } = image;
		const canvas = new OffscreenCanvas(width, height).getContext('2d')!;
		canvas.drawImage(image, 0, 0);
		image.close();
		const pixels = canvas.getImageData(0, 0, width, height).data;
		let bright = 0;
		for (let i = 0; i < pixels.length; i += 4)
			if (pixels[i] > 150 && pixels[i + 1] > 150 && pixels[i + 2] > 150) bright++;
		return { width, height, bright };
	}, png.toString('base64'));
	expect(decoded).toMatchObject(size);
	expect(decoded.bright, 'blank dark capture').toBeGreaterThan(200);
	expect(decoded.bright, 'expected dark theme').toBeLessThan((size.width * size.height) / 2);
	return png;
}

export function catalogCapture(directory: string, fixture: unknown) {
	const source = catalogSource();
	mkdirSync(directory, { recursive: true });
	expect(readdirSync(directory), 'Use a fresh catalog directory').toEqual([]);
	const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
	const fixtureSha256 = digest(JSON.stringify(fixture));
	const images: {
		page: string;
		viewport: string;
		file: string;
		width: number;
		height: number;
		sha256: string;
		bytes: number;
	}[] = [];
	async function save(
		browser: Page,
		page: string,
		viewport: string,
		size: { width: number; height: number }
	) {
		const file = page + '-' + viewport + '.png';
		const png = await catalogPng(browser, size);
		const image = { page, viewport, file, ...size, sha256: digest(png), bytes: png.length };
		writeFileSync(join(directory, file), png, { flag: 'wx' });
		images.push(image);
		return image;
	}
	return {
		save,
		finish(expected: string[]) {
			expect(images.map((image) => image.file).sort()).toEqual(expected);
			expect(catalogSource()).toEqual(source);
			expect(new Set(images.map((image) => image.sha256)).size).toBe(expected.length);
			const manifest = { version: 1, ...source, fixtureSha256, images };
			writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', {
				flag: 'wx'
			});
		}
	};
}

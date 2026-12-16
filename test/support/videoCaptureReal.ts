import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { VideoCaptureService } from '../../src/services/verification-evidence/VideoCaptureService';
import { videoCaptureFixture, captureDeclaration } from './videoCaptureFixture';
import { browserErrorCollector } from './browserTest';
import { videoCaptureDiagnostics } from './videoCaptureDiagnostics';
import type { TemporaryRepo } from './temporary.types';
import type { NativeRecordingSession } from '../../src/services/verification-evidence/NativeVideoRecorderService.types';

const signature = (state: string, viewport = { width: 160, height: 120 }) =>
	createHash('sha256').update(`${state}|${viewport.width}x${viewport.height}`).digest('hex');

export async function assertRealVideoCapture(repo: TemporaryRepo) {
	const f = await videoCaptureFixture(repo),
		declaration = globalThis.structuredClone(captureDeclaration);
	declaration.clips = [declaration.clips[0]];
	declaration.playlists[0].clips = ['first'];
	Object.assign(declaration.clips[0], {
		checkpoints: [
			{ viewport: 'desktop', entrySignature: signature('ready'), exitSignature: signature('done') }
		]
	});
	const service = new VideoCaptureService(repo.root);
	const rendered = renderedRateProbe();
	const result = await service.record({
		...f.options(),
		declaration,
		browserFactory: () => chromium.launch({ headless: true }),
		loadScript: async () => ({
			diagnostics: browserErrorCollector('chromium'),
			prepare: async ({ page }) => {
				await page.setContent(
					"<style>body{margin:0;background:white}button{width:120px;height:80px;background:red}i{display:block;width:20px;height:10px;background:blue;animation:m 300ms linear infinite alternate}@keyframes m{to{transform:translateX(100px)}}</style><button onclick=\"this.textContent='done';this.style.background='green'\">ready</button><i></i>"
				);
				await rendered.install(page);
			},
			perform: async ({ page, mark }) => {
				await rendered.start(page);
				await mark('state', 'ready');
				await page.getByRole('button').click();
				expect(await page.getByRole('button').textContent()).toBe('done');
				await mark('edge', 'finish');
				await mark('state', 'done');
				await page.waitForTimeout(600);
				await rendered.finish(page);
			},
			checkpoint: async ({ page }: NativeRecordingSession) => {
				const actual = await page.getByRole('button').textContent();
				return signature(actual!, page.viewportSize()!);
			}
		})
	});
	expect(result.recorded).toHaveLength(1);
	expect(result.captures[0].video).toMatchObject({
		frameRate: 30,
		entrySignature: signature('ready'),
		exitSignature: signature('done'),
		states: [
			{ id: 'ready', atSeconds: expect.any(Number) },
			{ id: 'done', atSeconds: expect.any(Number) }
		]
	});
	expect(result.captures[0].video!.sourceFrameRate).toBeGreaterThan(rendered.bar());
	expect(result.raw).toHaveLength(1);
	videoCaptureDiagnostics(result);
}

/**
 * Frames per second Chromium actually rendered while the script ran. The recorder must reach a
 * real 20 fps when Chromium renders that fast; on a busy host, most of the frames it rendered.
 */
function renderedRateProbe() {
	type Page = NativeRecordingSession['page'];
	type Scope = typeof globalThis & { __renderedFrames?: number };
	const read = (page: Page) =>
		page.evaluate(() => ({
			count: (globalThis as Scope).__renderedFrames!,
			at: performance.now()
		}));
	let first = { count: 0, at: 0 },
		rate = 0;
	return {
		install: (page: Page) =>
			page.evaluate(() => {
				(globalThis as Scope).__renderedFrames = 0;
				const count = () => {
					(globalThis as Scope).__renderedFrames!++;
					globalThis.requestAnimationFrame(count);
				};
				globalThis.requestAnimationFrame(count);
			}),
		start: async (page: Page) => {
			first = await read(page);
		},
		finish: async (page: Page) => {
			const last = await read(page);
			rate = ((last.count - first.count) * 1000) / (last.at - first.at);
		},
		bar: () => {
			expect(rate, 'Chromium rendered frames while the script ran').toBeGreaterThan(0);
			return Math.min(20, rate * 0.75);
		}
	};
}

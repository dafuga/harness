import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect, type Browser } from '../../../../test/support/browserTest';
import { hubUnits } from '../../../../scripts/shared-checks/checkHubUnits';
import { screenshots } from '../../../../scripts/shared-checks/checkUnitJobs';
import type { Shot, Receipt } from '../../../../scripts/shared-checks/checkUnitProtocol.types';
import { showState, isolated } from './render';
const root = resolve(import.meta.dirname, '../../../..');
const shots = hubUnits(root, []).flatMap(screenshots);
const sizes = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
const broker = process.env.HUB_UNIT_BROKER;
const candidates = resolve(import.meta.dirname, '../../.cache/unit-candidates');
const approved = resolve(import.meta.dirname, 'baselines');
const trial = process.env.HUB_TRIAL === '1';

async function capture(browser: Browser, baseURL: string, shot: Shot) {
	const page = await browser.newPage({
		baseURL,
		viewport: sizes[shot.viewport],
		timezoneId: 'UTC',
		locale: 'en-US',
		deviceScaleFactor: 1,
		reducedMotion: 'reduce',
		serviceWorkers: 'block'
	});
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (e) => {
		if (e.type() === 'error') errors.push(e.text());
	});
	page.setDefaultTimeout(6000);
	try {
		if (shot.kind === 'component') await isolated(page, shot.part, shot.state);
		else await showState(page, shot.route, shot.state, baseURL, shot.viewport);
		await page.evaluate(async () => {
			await document.fonts.ready;
			await Promise.all(
				[...document.images].filter((img) => img.getClientRects().length).map((img) => img.decode())
			);
			await new Promise<void>((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
			);
		});
		const image = await page.screenshot({ animations: 'disabled', caret: 'hide' });
		if (errors.length) throw Error('Browser error: ' + errors[0]?.slice(0, 120));
		return image;
	} finally {
		await page.close();
	}
}

async function verify(browser: Browser, baseURL: string, shot: Shot): Promise<Receipt> {
	const start = performance.now();
	let error: string | undefined;
	try {
		const image = await capture(browser, baseURL, shot);
		const file = shot.id + '.png';
		const baseline = resolve(trial ? candidates : approved, file);
		mkdirSync(candidates, { recursive: true });
		if (!existsSync(baseline)) {
			writeFileSync(resolve(candidates, file), image);
			throw Error('Missing baseline');
		}
		if (!image.equals(readFileSync(baseline)))
			expect(image).toMatchSnapshot(file, { threshold: 0.1, maxDiffPixelRatio: 0.001 });
	} catch (e) {
		error = String(e).split('\n')[0]?.slice(0, 180) || 'Failed';
	}
	return { id: shot.id, elapsedMs: Math.round(performance.now() - start), error };
}

test.describe.configure({ mode: 'parallel' });
if (!broker) {
	for (const shot of shots)
		test(shot.id, async ({ browser, baseURL }) => {
			expect((await verify(browser, baseURL!, shot)).error).toBeUndefined();
		});
} else {
	test('shared screenshot pool', async ({ browser, baseURL }) => {
		test.setTimeout(0);
		await Promise.all(
			Array.from({ length: Number(process.env.HUB_SLOTS) }, async (_, index) => {
				let receipt: Receipt | undefined;
				while (true) {
					const response = await fetch(broker, {
						method: 'POST',
						body: JSON.stringify({ index, receipt })
					});
					if (!response.ok) throw Error('Queue unavailable');
					const id = await response.text();
					if (id === 'stop') return;
					if (!id) continue;
					const shot = shots.find((s) => s.id === id);
					if (!shot) throw Error('Unknown screenshot ' + id);
					receipt = await verify(browser, baseURL!, shot);
				}
			})
		);
	});
}

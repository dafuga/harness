import { reviewDifference } from '../../../../scripts/shared-checks/checkUnitReview';
import { readReference, digest } from '../../../../scripts/shared-checks/checkUnitReferences';
import { comparePixels } from '../../../../scripts/shared-checks/checkUnitPixels';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
		const options = { animations: 'disabled', caret: 'hide' } as const;
		const image =
			shot.kind === 'component' && !trial
				? await page
						.locator('[data-part="' + shot.part + '"]:visible')
						.first()
						.screenshot({ ...options, timeout: 2000 })
				: await page.screenshot(options);
		if (errors.length) throw Error('Browser error: ' + errors[0]?.slice(0, 120));
		return image;
	} finally {
		await page.close();
	}
}

function compare(shot: Shot, image: Buffer) {
	const path = resolve(candidates, shot.id);
	mkdirSync(candidates, { recursive: true });
	writeFileSync(path + '.png', image);
	if (trial) return;
	rmSync(path + '.diff.png', { force: true });
	rmSync(path + '.json', { force: true });
	const reference = readReference(root, shot);
	if (image.equals(reference.image)) return { match: 100, approved: false };
	const { diff, match, total, different } = comparePixels(reference.image, image);
	if (diff) {
		writeFileSync(path + '.diff.png', diff);
		writeFileSync(
			path + '.json',
			JSON.stringify({
				shot,
				prototype: reference.prototype,
				reference: reference.sha256,
				actual: digest(image),
				match,
				total,
				different
			})
		);
	}
	return {
		match,
		approved:
			!!diff && reviewDifference(root, shot.id, reference.prototype, [reference.image, image, diff])
	};
}
async function verify(browser: Browser, baseURL: string, shot: Shot): Promise<Receipt> {
	const start = performance.now();
	let error: string | undefined;
	let match: number | undefined;
	try {
		const image = await capture(browser, baseURL, shot);
		const result = compare(shot, image);
		match = result?.match;
		if (!result?.approved && match !== undefined && match < 100)
			error = 'Unapproved prototype difference (' + match.toFixed(4) + '% match)';
	} catch (e) {
		error = String(e).split('\n')[0]?.slice(0, 180) || 'Failed';
	}
	return { id: shot.id, match, elapsedMs: Math.round(performance.now() - start), error };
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

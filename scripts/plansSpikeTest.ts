import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { comparePixels } from './shared-checks/checkUnitPixels.ts';

const out = resolve('.cache/harness/rbscd6');
const source = resolve('output/build-plans/prototypes/harness-hub-final/plans');
const plan = JSON.parse(readFileSync(source + '/plan.json', 'utf8'));
const all = plan.sections.find((s: { id: string }) => s.id === 'PlansPage').referenceCrops;
assert.equal(all.length, 12);
const start = performance.now();
const browser = await chromium.launch();
try {
	const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
	page.setDefaultTimeout(4000);
	const errors: string[] = [];
	page.on('pageerror', (e) => {
		console.log(e.message);
		errors.push(e.message);
	});
	page.on('request', (r) => {
		if (/^https?:/.test(r.url())) errors.push('External request');
	});
	const url = pathToFileURL(out + '/index.html').href;
	if (!process.argv[2]) {
		const staticPage = await browser.newPage({ javaScriptEnabled: false, offline: true });
		await staticPage.goto(url);
		assert.equal(await staticPage.locator('[data-part=ItemCard],[data-part=PlanCard]').count(), 8);
		assert(
			await staticPage
				.getByText('Reliable offline downloads and QA checklist', { exact: true })
				.isVisible()
		);
		await staticPage.close();
		console.log('Server HTML renders without JavaScript');
	}
	page.on('console', (entry) => {
		if (/hydration|mismatch/i.test(entry.text())) errors.push(entry.text());
	});
	const scores: Record<string, number> = {};
	const checks = all.filter(
		(shot: { id: string }) => !process.argv[2] || new RegExp(process.argv[2]).test(shot.id)
	);
	assert(checks.length);
	for (const shot of checks) {
		const name = shot.state + '-' + shot.viewport;
		const expected = readFileSync(source + '/' + shot.file);
		assert.equal(createHash('sha256').update(expected).digest('hex'), shot.sha256);
		await page.setViewportSize({ width: shot.width, height: shot.height });
		await page.goto('about:blank');
		await page.goto(url + '#' + shot.state);
		await page.waitForSelector('body[data-ready="' + shot.state + '"]');
		const cards = page.locator('[data-part=ItemCard],[data-part=PlanCard]');
		assert.equal(await cards.count(), shot.state === 'default' ? 8 : 0);
		if (shot.state === 'default') {
			assert.equal(await page.locator('[data-field=map-progress] [data-segment]').count(), 9);
			assert.equal(await cards.nth(2).getByRole('meter').getAttribute('aria-valuenow'), '60');
			assert.match(await cards.nth(2).innerText(), /Reliable offline downloads/);
			assert.match(await page.locator('.head').innerText(), /8 plans · 3 waiting/);
		}
		if (shot.state === 'loading') assert.equal(await page.locator('.proj-sk-card').count(), 6);
		if (shot.state === 'empty')
			assert(await page.getByText('No plans yet', { exact: true }).isVisible());
		if (shot.state === 'unavailable')
			assert(await page.getByRole('button', { name: 'Try again' }).isVisible());
		await page.evaluate(async () => {
			await document.fonts.ready;
			if (!document.fonts.check('700 16px Inter')) throw Error('Missing font');
			for (const img of document.images) if (img.getClientRects().length) await img.decode();
			const region = document.querySelector('.hs-content')!;
			const boxes = () =>
				JSON.stringify([...region.children].map((el) => el.getBoundingClientRect()));
			const a = boxes();
			await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
			if (
				boxes() !== a ||
				document.documentElement.scrollWidth > innerWidth ||
				region.scrollWidth > region.clientWidth
			)
				throw Error('Overflow or unstable layout');
		});
		const image = await page.screenshot({
			path: out + '/' + name + '.png',
			animations: 'disabled'
		});
		const score = comparePixels(expected, image);
		scores[name] = score.match;
		console.log(name, score.match.toFixed(2));
		if (score.diff) writeFileSync(out + '/' + name + '-diff.png', score.diff);
		if (score.match < 90) process.exitCode = 1;
	}
	if (checks.length === all.length) {
		await page.goto(url + '#unavailable');
		await page.getByRole('button', { name: 'Try again' }).click();
		await page.waitForSelector('body[data-ready=default]');
		const card = page
			.locator('[data-part=ItemCard],[data-part=PlanCard]')
			.nth(2)
			.getByRole('button');
		await card.press('Enter');
		const panel = page.getByRole('dialog');
		await panel.waitFor();
		assert.match(await panel.innerText(), /Test on a slow connection/);
		await page.screenshot({ path: out + '/detail.png', animations: 'disabled' });
		await page.keyboard.press('Escape');
		await panel.waitFor({ state: 'hidden' });
		await page.keyboard.press('F2');
		await panel.getByText('Empty', { exact: true }).click();
		await page.waitForSelector('body[data-ready=empty]');
		await page.getByRole('button', { name: 'Jordan Doe, profile' }).first().click();
		await panel.getByText('Eight plans').click();
		await page.waitForSelector('body[data-ready=default]');
		const shell = await page.locator('.hs-shell').elementHandle();
		await page.keyboard.press('F2');
		await panel.getByText('Refresh from mock factory').click();
		await page.waitForSelector('body[data-ready=factory]');
		await page.getByText('Updated by the mock factory').waitFor();
		assert(await shell!.evaluate((el) => el.isConnected));
		await page.keyboard.press('F2');
		await panel.getByText('Read saved design offline').click();
		await page.getByText(/Offline copy/).waitFor();
		assert.equal(await page.getByText('Updated by the mock factory').count(), 0);
		await page.reload();
		await page.getByText(/Offline copy/).waitFor();
		assert.equal(await page.locator('[data-part=PlanCard]').count(), 1);
		assert.deepEqual(errors, []);
		console.log('Retry, keyboard detail, close, state changes and offline checks passed');
		writeFileSync(out + '/scores.json', JSON.stringify(scores, null, 2));
	}
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
console.log({ verifyMs: performance.now() - start });

import {
	comparisonCss,
	pageFrames,
	layoutCrop
} from '../../../../src/commands/planning-collaboration/design-command/prototypeComparisonMode';
import { compareCapture } from '../../../../scripts/shared-checks/checkUnitBuildReference';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect, type Browser } from '../../../../test/support/browserTest';
import { hubUnits } from '../../../../scripts/shared-checks/checkHubUnits';
import { screenshots } from '../../../../scripts/shared-checks/checkUnitJobs';
import type { Shot, Receipt } from '../../../../scripts/shared-checks/checkUnitProtocol.types';
import type {
	CandidateRenderJob,
	CandidateRenderResult
} from '../../../../scripts/shared-checks/checkUnitCandidate';
import { renderCandidateOnBrowser } from './renderCandidate';
import { showState, isolated } from './render';
const root = resolve(import.meta.dirname, '../../../..');
const shots = hubUnits(root, []).flatMap(screenshots);
const sizes = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
const broker = process.env.HUB_UNIT_BROKER;
const candidates = resolve(import.meta.dirname, '../../.cache/unit-candidates');

const trial = process.env.HUB_TRIAL === '1';

const frameFor = pageFrames();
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
		if (shot.part === 'AppShell')
			await showState(
				page,
				shot.route,
				shot.state.slice(shot.route.length + 1),
				baseURL,
				shot.viewport
			);
		else if (shot.kind === 'component') await isolated(page, shot.part, shot.state);
		else await showState(page, shot.route, shot.state, baseURL, shot.viewport);
		await page.addStyleTag({ content: comparisonCss });
		await page.evaluate(async () => {
			await document.fonts.ready;
			await Promise.all(
				[...document.images]
					.filter((img) => {
						const r = img.getBoundingClientRect();
						return r.width > 0 && r.height > 0 && r.top < window.innerHeight;
					})
					.map((img) => img.decode())
			);
			await new Promise<void>((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
			);
		});
		const options = { animations: 'disabled', caret: 'hide' } as const;
		const layout = shot.part === 'AppShell' ? await layoutCrop(page, shot.route) : undefined;
		const image = layout
			? layout.bytes
			: shot.kind === 'component' && !trial
				? await page
						.locator(
							'[data-part="' + shot.part + '"]:visible, main[data-absent-part="' + shot.part + '"]'
						)
						.first()
						.screenshot({ ...options, timeout: 2000 })
				: await page.screenshot(options);
		if (errors.length) throw Error('Browser error: ' + errors[0]?.slice(0, 120));
		return { image, frame: layout?.frame };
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
	rmSync(path + '.build-diff.png', { force: true });
	return compareCapture(root, shot, image, path);
}
async function verify(browser: Browser, baseURL: string, shot: Shot): Promise<Receipt> {
	const start = performance.now();
	const elapsed = () => Math.round(performance.now() - start);
	try {
		const image = await frameFor(shot, () => capture(browser, baseURL, shot));
		const result = compare(shot, image);
		return { id: shot.id, ...result, elapsedMs: elapsed() };
	} catch (e) {
		return {
			id: shot.id,
			elapsedMs: elapsed(),
			error: String(e).split('\n')[0]?.slice(0, 180) || 'Failed'
		};
	}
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
				let candidateResult: CandidateRenderResult | undefined;
				while (true) {
					const response = await fetch(broker, {
						method: 'POST',
						body: JSON.stringify({ index, receipt, candidateResult })
					});
					receipt = undefined;
					candidateResult = undefined;
					if (!response.ok) throw Error('Queue unavailable');
					const payload = await response.text();
					if (payload === 'stop') return;
					if (!payload) continue;
					if (payload.startsWith('{')) {
						candidateResult = await renderCandidateOnBrowser(
							browser,
							JSON.parse(payload) as CandidateRenderJob
						);
						continue;
					}
					const shot = shots.find((s) => s.id === payload);
					if (!shot) throw Error('Unknown screenshot ' + payload);
					receipt = await verify(browser, baseURL!, shot);
				}
			})
		);
	});
}

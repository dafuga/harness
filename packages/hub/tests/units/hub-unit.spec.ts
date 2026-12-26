import { stripVTControlCharacters } from 'node:util';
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
import { screenSizes, withTablet } from '../../../../scripts/shared-checks/TestFactory/pictureSets';
import { screenshots } from '../../../../scripts/shared-checks/checkUnitJobs';
import type { Shot, Receipt } from '../../../../scripts/shared-checks/checkUnitProtocol.types';
import type {
	CandidateRenderJob,
	CandidateRenderResult
} from '../../../../scripts/shared-checks/checkUnitCandidate';
import { renderCandidateOnBrowser } from './renderCandidate';
import { showState, isolated } from './render';
const root = resolve(import.meta.dirname, '../../../..');
const shots = withTablet(root, hubUnits(root, []).flatMap(screenshots));
const broker = process.env.HUB_UNIT_BROKER;
const candidates = resolve(import.meta.dirname, '../../.cache/unit-candidates');

const trial = process.env.HUB_TRIAL === '1';

const frameFor = pageFrames();
async function capture(browser: Browser, baseURL: string, shot: Shot) {
	const page = await browser.newPage({
		baseURL,
		viewport: screenSizes[shot.viewport],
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
		if (shot.kind !== 'component' || shot.part !== 'LabelOverlayToggle')
			await page.addStyleTag({ content: comparisonCss });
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
	} catch (e) {
		// A page that broke usually explains why the wait after it timed out, so it goes first.
		if (!errors.length || String(e).includes('Browser error: ')) throw e;
		throw Error('Browser error: ' + errors[0]?.slice(0, 120) + '\n' + String(e));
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
/** The first lines of a failure, which name the locator and what was received, without colours. */
function failureReason(error: unknown): string {
	const plain = stripVTControlCharacters(String(error));
	const lines = plain.split('\n').map((line) => line.trim());
	return lines.filter(Boolean).slice(0, 6).join(' | ').slice(0, 400) || 'Failed';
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
			error: failureReason(e)
		};
	}
}

const poolRounds = 5000;
const capturesPerRound = 64;
type LaneResult = { receipt?: Receipt; candidateResult?: CandidateRenderResult };

async function captureWork(browser: Browser, baseURL: string, work: string): Promise<LaneResult> {
	if (work.startsWith('{')) {
		const job = JSON.parse(work) as CandidateRenderJob;
		return { candidateResult: await renderCandidateOnBrowser(browser, job) };
	}
	const shot = shots.find((s) => s.id === work);
	if (!shot) throw Error('Unknown screenshot ' + work);
	return { receipt: await verify(browser, baseURL, shot) };
}

async function poolLane(
	browser: Browser,
	baseURL: string,
	index: number,
	progress: { captures: number }
) {
	let result: LaneResult = {};
	while (true) {
		const last = progress.captures >= capturesPerRound;
		const body = JSON.stringify({ index, last, ...result });
		const response = await fetch(broker!, { method: 'POST', body });
		if (!response.ok) throw Error('Queue unavailable');
		if (last) return;
		result = {};
		const work = await response.text();
		if (!work) continue;
		result = await captureWork(browser, baseURL, work);
		progress.captures++;
	}
}

test.describe.configure({ mode: 'parallel' });
if (!broker) {
	for (const shot of shots)
		test(shot.id, async ({ browser, baseURL }) => {
			expect((await verify(browser, baseURL!, shot)).error).toBeUndefined();
		});
} else {
	// Playwright keeps every browser call of a test and rescans the list on each new one.
	// End the test after a bounded number of captures so a warm pool never slows down.
	for (let round = 0; round < poolRounds; round++)
		test('shared screenshot pool ' + round, async ({ browser, baseURL }) => {
			test.setTimeout(0);
			const progress = { captures: 0 };
			await Promise.all(
				Array.from({ length: Number(process.env.HUB_SLOTS) }, (_, index) =>
					poolLane(browser, baseURL!, index, progress)
				)
			);
		});
}

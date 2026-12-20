import type { BrowserContext } from '@playwright/test';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';
import { recordPageMetrics } from './support/pageMetrics';
import type { PageSample } from './support/pageMetrics.types';

const pause = (ms = 60) => new Promise((done) => setTimeout(done, ms));
const file = (
	[name, initiatorType]: [string, string],
	startTime: number,
	decodedBodySize: number
) => ({
	name: `http://hub.test${name}`,
	initiatorType,
	startTime,
	duration: 5,
	transferSize: decodedBodySize / 2,
	decodedBodySize
});

/** The recorder's own page scripts, as it hands them to the browser. */
async function pageScripts(): Promise<string> {
	const scripts: string[] = [];
	const context = {
		exposeBinding: async () => {},
		addInitScript: async (script: () => void) => void scripts.push(`(${script.toString()})();`),
		pages: () => []
	} as unknown as BrowserContext;
	await recordPageMetrics(context, { file: '/dev/null', runId: 'r', commit: 'c', app: 'hub' });
	return scripts.join('\n');
}

/** Runs those scripts in a simulated page with known network timings. */
async function measuredPage() {
	const samples: PageSample[] = [];
	const files = [
		file(['/app.js', 'script'], 1, 4000),
		file(['/app.css', 'link'], 1, 600),
		file(['/api/tiles', 'fetch'], 2, 400)
	];
	const load = { loadEventEnd: 90, responseStart: 3, responseEnd: 4, transferSize: 500 };
	const started = performance.now();
	const now = () => performance.now() - started + 10;
	let boxes: Record<string, string> = {};
	let changed = () => {};
	const listeners: [string, () => void][] = [];
	const window: Record<string, unknown> = {
		URL,
		setTimeout,
		innerWidth: 1280,
		innerHeight: 720,
		location: new URL('http://hub.test/?unit=secret-query'),
		requestAnimationFrame: (run: () => void) => setTimeout(run, 5),
		addEventListener: (type: string, run: () => void) => listeners.push([type, run]),
		performance: {
			now,
			timeOrigin: 1,
			setResourceTimingBufferSize: () => {},
			getEntriesByType: (type: string) =>
				type === 'navigation' ? [{ ...load, decodedBodySize: 1000 }] : files,
			getEntriesByName: () => [{ startTime: 20 }]
		},
		document: {
			querySelector: (selector: string) => {
				const name = selector.includes('preview-unit') ? 'data-preview-unit' : 'data-page';
				return name in boxes ? { childElementCount: 1, getAttribute: () => boxes[name] } : null;
			}
		},
		MutationObserver: class {
			constructor(run: () => void) {
				changed = run;
			}
			observe() {}
		},
		__harnessPageSample: async (sample: PageSample) => void samples.push(sample)
	};
	window.top = window;
	runInNewContext(`top = globalThis;\n${await pageScripts()}`, window);
	const show = async (next: Record<string, string>) => {
		boxes = next;
		changed();
		await pause();
	};
	const click = () => listeners.filter(([type]) => type === 'click').forEach(([, run]) => run());
	return { samples, files, show, click, now };
}

const shell = (page: string) => ({ 'data-page': page });

test('the first view reports real load, render and script readings', async () => {
	const { samples, show } = await measuredPage();
	await show(shell('home'));
	const sample = samples.at(-1)!;
	expect(sample).toMatchObject({
		view: 0,
		page: 'home',
		unit: null,
		path: '/',
		loadMs: 90,
		ttfbMs: 3,
		bundleBytes: 4000,
		transferBytes: 3000,
		decodedBytes: 6000,
		requestCount: 4,
		calls: [{ path: '/api/tiles', durationMs: 5 }]
	});
	expect(sample.renderMs).toBeGreaterThan(0);
	expect(JSON.stringify(samples)).not.toContain('secret-query');
});

test('opening another page starts a view without invented load or size readings', async () => {
	const { samples, files, show, click, now } = await measuredPage();
	await show(shell('home'));
	click();
	files.push(file(['/api/tasks', 'fetch'], now() + 1, 100));
	await show(shell('tasks'));
	const last = samples.at(-1)!;
	expect(last).toMatchObject({
		view: 1,
		page: 'tasks',
		loadMs: null,
		bundleBytes: null,
		transferBytes: null,
		requestCount: null,
		calls: [{ path: '/api/tasks', durationMs: 5 }]
	});
	expect(last.renderMs).toBeGreaterThan(0);
	expect(samples.filter(({ view }) => view === 0).at(-1)!.page).toBe('home');
});

test('a page that settles by itself stays one view, and a preview reports its component', async () => {
	const { samples, show } = await measuredPage();
	await show(shell('home'));
	await show(shell('tasks'));
	expect(samples.at(-1)).toMatchObject({ view: 0, page: 'tasks', loadMs: 90 });
	await show({ 'data-preview-unit': 'reports.component.footer' });
	expect(samples.at(-1)).toMatchObject({ view: 0, unit: 'reports.component.footer', page: null });
});

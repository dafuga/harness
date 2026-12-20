import type { BrowserContext } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import type { MeasuredPage, PageMetricsRun, PageSample } from './pageMetrics.types';

/** Present only when the Harness test engine asked this run to keep page measurements. */
export function pageMetricsRun(
	env: Record<string, string | undefined> = process.env
): PageMetricsRun | undefined {
	const file = env.HARNESS_PAGE_METRICS_FILE;
	const runId = env.HARNESS_PAGE_METRICS_RUN;
	const commit = env.HARNESS_PAGE_METRICS_COMMIT;
	const app = env.HARNESS_PAGE_METRICS_APP;
	return file && runId && commit && app ? { file, runId, commit, app } : undefined;
}

/** Keep route words and replace anything that could be an ID, name or address. */
export function routeName(path: string): string {
	const words = path
		.split('/')
		.filter(Boolean)
		.slice(0, 5)
		.map((part) => (/^[a-z][a-z-]{0,23}$/.test(part) ? part : ':id'));
	return words.join('/') || 'home';
}

export function deviceFor(width: number): 'desktop' | 'tablet' | 'mobile' {
	if (width < 768) return 'mobile';
	return width < 1100 ? 'tablet' : 'desktop';
}

export function historyRow(run: PageMetricsRun, sample: PageSample, now = new Date()) {
	return {
		version: 1 as const,
		runId: run.runId,
		commit: run.commit,
		pageId: `${run.app}/${routeName(sample.path)}`,
		device: deviceFor(sample.width),
		width: sample.width,
		height: sample.height,
		recordedAt: now.toISOString(),
		ttfbMs: sample.ttfbMs,
		fcpMs: sample.fcpMs,
		lcpMs: sample.lcpMs,
		interactionMs: sample.interactionMs,
		calls: sample.calls.map(({ path, durationMs }) => ({
			kind: 'api' as const,
			name: routeName(path),
			durationMs
		})),
		transferBytes: sample.transferBytes,
		decodedBytes: sample.decodedBytes,
		requestCount: sample.requestCount
	};
}

/**
 * Record every page load in a context. Pages report as they go, because a page that navigates away
 * can no longer be asked. Measuring must never change a test's result, so failures are dropped.
 */
export async function recordPageMetrics(
	context: BrowserContext,
	run = pageMetricsRun()
): Promise<() => Promise<void>> {
	if (!run) return async () => {};
	const latest = new Map<string, PageSample>();
	const pages = new WeakMap<object, number>();
	let count = 0;
	try {
		await context.exposeBinding('__harnessPageSample', ({ page }, sample: PageSample) => {
			if (!pages.has(page)) pages.set(page, ++count);
			latest.set(`${pages.get(page)}:${sample.load}`, sample);
		});
		await context.addInitScript(samplePage);
		await context.addInitScript(watchPage);
	} catch {
		return async () => {};
	}
	return async () => {
		const ask = () =>
			(globalThis as unknown as { __harnessSendSample?: () => unknown }).__harnessSendSample?.();
		const open = context.pages().map((page) => page.evaluate(ask));
		const limit = new Promise((done) => setTimeout(done, 1_000));
		await Promise.race([Promise.allSettled(open), limit]);
		try {
			const rows = [...latest.values()].map((sample) => JSON.stringify(historyRow(run, sample)));
			if (rows.length) appendFileSync(run.file, `${rows.join('\n')}\n`);
		} catch {
			// The test result matters more than its measurement.
		}
	};
}

/** Runs inside the page, so it cannot use anything outside its own body. */
function samplePage() {
	const page = globalThis as unknown as MeasuredPage;
	const { location, performance } = page;
	if (page !== page.top || !location.protocol.startsWith('http')) return;
	performance.setResourceTimingBufferSize(10_000);
	const readings: NonNullable<MeasuredPage['__harnessReadings']> = {
		lcpMs: null,
		interactionMs: null
	};
	page.__harnessReadings = readings;
	page.__harnessSendSample = () => {
		const load = performance.getEntriesByType('navigation')[0];
		if (!load) return undefined;
		const files = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
		const all = [load as PerformanceNavigationTiming, ...files];
		const total = (read: (file: PerformanceResourceTiming) => number) =>
			all.reduce((sum, file) => sum + read(file), 0);
		const ttfbMs = all[0].responseStart;
		const calls = files
			.map((file) => ({ path: new URL(file.name).pathname, durationMs: file.duration }))
			.filter(({ path }) => path.startsWith('/api/'))
			.slice(0, 100);
		return page
			.__harnessPageSample({
				load: performance.timeOrigin,
				path: location.pathname,
				width: page.innerWidth,
				height: page.innerHeight,
				ttfbMs: ttfbMs > 0 ? ttfbMs : null,
				fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
				...readings,
				transferBytes: total((file) => file.transferSize),
				decodedBytes: total((file) => file.decodedBodySize),
				requestCount: all.length,
				calls
			})
			.catch(() => {});
	};
}

/** Runs inside the page after samplePage, and sends a new sample whenever a reading changes. */
function watchPage() {
	const page = globalThis as unknown as MeasuredPage;
	const readings = page.__harnessReadings;
	if (!readings) return;
	// Keep the original timer: a test may replace timers, but these readings need real ones.
	const later = page.setTimeout.bind(page);
	let waiting = false;
	const soon = () => {
		if (waiting) return;
		waiting = true;
		later(() => {
			waiting = false;
			void page.__harnessSendSample?.();
		}, 100);
	};
	const watch = (type: string, read: (entry: PerformanceEntry) => void, options = {}) => {
		try {
			new PerformanceObserver((list) => {
				list.getEntries().forEach(read);
				soon();
			}).observe({ type, buffered: true, ...options });
		} catch {
			// Not every engine reports this reading. It stays null.
		}
	};
	watch('largest-contentful-paint', (entry) => (readings.lcpMs = entry.startTime));
	const interaction = (entry: PerformanceEntry & { interactionId?: number }) => {
		if (entry.interactionId)
			readings.interactionMs = Math.max(readings.interactionMs ?? 0, entry.duration);
	};
	watch('event', interaction, { durationThreshold: 16 });
	watch('resource', () => {});
	page.addEventListener('load', soon);
	page.addEventListener('pagehide', () => void page.__harnessSendSample?.());
}

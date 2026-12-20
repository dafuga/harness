import type { BrowserContext } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import { identifyPage, samplePage, watchPage } from './pageMetricsScripts';
import type { PageMetricsRun, PageSample } from './pageMetrics.types';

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

/**
 * A preview is named by its component and a single-page app by the page it shows, because neither is
 * in the route. Queries are never read. The test engine keeps only previews of registered units.
 */
export function pageIdFor(app: string, { path, page, unit }: PageSample): string {
	if (unit && /^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+$/.test(unit)) return `${app}/unit/${unit}`;
	const route = routeName(path);
	if (!page || routeName(page) !== page) return `${app}/${route}`;
	return `${app}/${route.split('/')[0] === page ? route : page}`;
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
		pageId: pageIdFor(run.app, sample),
		device: deviceFor(sample.width),
		width: sample.width,
		height: sample.height,
		recordedAt: now.toISOString(),
		loadMs: sample.loadMs,
		renderMs: sample.renderMs,
		bundleBytes: sample.bundleBytes,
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
 * Record every page view in a context. Pages report as they go, because a page that navigates away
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
			latest.set(`${pages.get(page)}:${sample.load}:${sample.view}`, sample);
		});
		await context.addInitScript(samplePage);
		await context.addInitScript(identifyPage);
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

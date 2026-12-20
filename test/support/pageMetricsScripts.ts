import type { MeasuredPage, PageView } from './pageMetrics.types';

/**
 * Runs inside the page, so it cannot use anything outside its own body. Only the first view loads a
 * document, so a later view leaves load and size readings empty instead of reporting a part of them.
 */
export function samplePage() {
	const page = globalThis as unknown as MeasuredPage;
	const { location, performance } = page;
	if (page !== page.top || !location.protocol.startsWith('http')) return;
	performance.setResourceTimingBufferSize(10_000);
	const since = (e: number | null | undefined, s: number) => (e && e >= s ? e - s : null);
	const loadReadings = (load: PerformanceNavigationTiming, files: PerformanceResourceTiming[]) => {
		const total = (list: PerformanceResourceTiming[], key: 'transferSize' | 'decodedBodySize') =>
			list.reduce((sum, file) => sum + file[key], 0);
		const scripts = files.filter(
			({ initiatorType, name }) =>
				initiatorType === 'script' || /\.(?:m?js|ts|svelte)$/.test(new URL(name).pathname)
		);
		return {
			loadMs: load.loadEventEnd || null,
			ttfbMs: load.responseStart || null,
			bundleBytes: total(scripts, 'decodedBodySize') || null,
			transferBytes: total([load, ...files], 'transferSize'),
			decodedBytes: total([load, ...files], 'decodedBodySize'),
			requestCount: files.length + 1
		};
	};
	page.__harnessSendSample = () => {
		const load = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
		const view = page.__harnessView;
		if (!load || !view) return undefined;
		const files = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter(
			({ startTime }) => startTime >= view.start
		);
		const first = view.index === 0;
		const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
		const none = { loadMs: null, ttfbMs: null, bundleBytes: null, fcpMs: null };
		const unsized = { transferBytes: null, decodedBytes: null, requestCount: null };
		const base = first ? { ...loadReadings(load, files), fcpMs: fcp } : { ...none, ...unsized };
		const renderStart = first ? load.responseEnd : view.start;
		const sample = {
			load: performance.timeOrigin,
			view: view.index,
			path: location.pathname,
			page: view.page,
			unit: view.unit,
			width: page.innerWidth,
			height: page.innerHeight,
			...base,
			renderMs: since(view.shownAt ?? base.fcpMs, renderStart),
			lcpMs: view.lcpMs,
			interactionMs: view.interactionMs,
			calls: files
				.map((file) => ({ path: new URL(file.name).pathname, durationMs: file.duration }))
				.filter(({ path }) => path.startsWith('/api/'))
				.slice(0, 100)
		};
		return page.__harnessPageSample(sample).catch(() => {});
	};
}

/**
 * Runs inside the page after samplePage. Follows which page or component is shown. A change that
 * follows a click, key or history move is a new view; any other change only names the current one.
 */
export function identifyPage() {
	const page = globalThis as unknown as MeasuredPage;
	if (!page.__harnessSendSample) return;
	const { document, performance } = page;
	// Keep the originals: a test may replace clocks, but these readings need real ones.
	const now = performance.now.bind(performance);
	const frame = page.requestAnimationFrame.bind(page);
	const open = (index: number, start: number): PageView => ({
		index,
		start,
		page: null,
		unit: null,
		shownAt: null,
		lcpMs: null,
		interactionMs: null
	});
	let view = (page.__harnessView = open(0, 0));
	let action: number | null = null;
	const acted = () => (action = now());
	for (const type of ['pointerdown', 'keydown', 'click', 'popstate'])
		page.addEventListener(type, acted, { capture: true, passive: true });
	const visible = () => {
		const preview = document.querySelector('[data-preview-unit]');
		const shell = document.querySelector('[data-harness-component="app-shell"][data-page]');
		if (!(preview ?? shell)?.childElementCount) return undefined;
		const read = (box: Element | null, name: string) => box?.getAttribute(name) ?? null;
		return { unit: read(preview, 'data-preview-unit'), page: read(shell, 'data-page') };
	};
	const look = () => {
		const shown = visible();
		if (!shown) return;
		const named = view.shownAt !== null;
		if (named && view.unit === shown.unit && view.page === shown.page) return;
		if (named && action !== null) {
			void page.__harnessSendSample?.();
			view = page.__harnessView = open(view.index + 1, action);
		}
		action = null;
		const current = Object.assign(view, shown, { shownAt: now() });
		frame(() => {
			current.shownAt = now();
			void page.__harnessSendSample?.();
		});
	};
	new MutationObserver(look).observe(document, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['data-page', 'data-preview-unit']
	});
}

/** Runs inside the page after identifyPage, and sends a new sample whenever a reading changes. */
export function watchPage() {
	const page = globalThis as unknown as MeasuredPage;
	if (!page.__harnessView) return;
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
	watch('largest-contentful-paint', (entry) => {
		const view = page.__harnessView;
		if (view?.index === 0) view.lcpMs = entry.startTime;
	});
	const interaction = (entry: PerformanceEntry & { interactionId?: number }) => {
		const view = page.__harnessView;
		if (view && entry.interactionId)
			view.interactionMs = Math.max(view.interactionMs ?? 0, entry.duration);
	};
	watch('event', interaction, { durationThreshold: 16 });
	watch('resource', () => {});
	page.addEventListener('load', soon);
	page.addEventListener('pagehide', () => void page.__harnessSendSample?.());
}

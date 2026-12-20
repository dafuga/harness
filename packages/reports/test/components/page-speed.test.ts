import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageSpeed from '../../src/components/projects-sessions/hub-home/PageSpeed.svelte';
import { aggregatePageSpeedHistory } from '../../src/lib/projects-sessions/hub-home/pageSpeedProjection';
import type {
	PageSpeedData,
	PageSpeedHistoryRow
} from '../../src/lib/projects-sessions/hub-home/pageSpeedProjection.types';

const SHA_A = 'a1b2c3d'.padEnd(40, '0');
const SHA_B = '1122334'.padEnd(40, '0');

function renderSpeed(measurements?: PageSpeedData): string {
	return render(PageSpeed, { props: { measurements } })
		.body.replace(/<!--.*?-->/g, '')
		.replace(/\s+/g, ' ');
}

function makeRow(overrides: Partial<PageSpeedHistoryRow> = {}): PageSpeedHistoryRow {
	return {
		version: 1,
		runId: 'run-1',
		commit: SHA_A,
		pageId: 'ProjectsPage',
		device: 'mobile',
		width: 390,
		height: 844,
		recordedAt: '2026-12-20T10:00:00Z',
		ttfbMs: 180,
		fcpMs: 1100,
		lcpMs: 1900,
		interactionMs: 60,
		calls: [{ kind: 'factory', name: 'ProjectsFactory.list', durationMs: 95 }],
		transferBytes: 240_000,
		decodedBytes: 600_000,
		requestCount: 16,
		...overrides
	};
}

test('renders v1 history trend, budget warnings, vitals, and omits feedback controls', () => {
	const aggregated = aggregatePageSpeedHistory([
		makeRow({ commit: SHA_A, transferBytes: 240_000, lcpMs: 1900 }),
		makeRow({
			commit: SHA_B,
			recordedAt: '2026-12-20T12:00:00Z',
			transferBytes: 420_000,
			lcpMs: 2800,
			requestCount: 24,
			calls: [
				{ kind: 'factory', name: 'ProjectsFactory.list', durationMs: 140 },
				{ kind: 'api', name: 'https://secret.example/token?k=1', durationMs: 999 }
			]
		})
	]).get('ProjectsPage')!;
	const html = renderSpeed({
		current: aggregated.current,
		history: aggregated.history,
		budgets: { transferBytes: 350_000, lcpMs: 2500 }
	});
	expect(html).toContain('Over budget');
	expect(html).toContain('Page size 420 KB of 350 KB allowed');
	expect(html).toContain('role="alert"');
	expect(html).toContain('Transfer size exceeded: 420 KB > 350 KB (mobile)');
	expect(html).toContain('LCP exceeded: 2800 ms > 2500 ms (mobile)');
	expect(html).toContain('History by commit · mobile (390×844)');
	expect(html).toContain('2 commits');
	expect(html).toContain('a1b2c3d');
	expect(html).toContain('1122334');
	expect(html).toContain('TTFB 180 ms');
	expect(html).toContain('FCP 1100 ms');
	expect(html).toContain('LCP 2800 ms');
	expect(html).toContain('24 req');
	expect(html).toContain('slowest factory ProjectsFactory.list 140 ms');
	expect(html).not.toContain('secret.example');
	expect(html).not.toMatch(/<button|<input|<textarea|Feedback/i);
});

test('renders within-budget Good pill and no alert box when all v1 limits pass', () => {
	const aggregated = aggregatePageSpeedHistory([makeRow()]).get('ProjectsPage')!;
	const html = renderSpeed({
		current: aggregated.current,
		history: aggregated.history,
		budgets: { transferBytes: 350_000, lcpMs: 2500 }
	});
	expect(html).toContain('Good');
	expect(html).toContain('Page size 240 KB of 350 KB allowed');
	expect(html).not.toContain('role="alert"');
	expect(html).not.toContain('Over budget');
});

test('renders partial vitals as unavailable and formats missing budget violations safely', () => {
	const aggregated = aggregatePageSpeedHistory([
		makeRow({
			device: 'desktop',
			width: 1440,
			height: 900,
			fcpMs: null,
			lcpMs: null,
			transferBytes: null,
			calls: []
		})
	]).get('ProjectsPage')!;
	const html = renderSpeed({
		current: aggregated.current,
		warnings: [
			{
				metric: 'lcpMs',
				device: 'desktop',
				measured: null,
				limit: 2500,
				reason: 'missing',
				unit: 'ms',
				label: 'LCP',
				operation: 'https://leaky.example/path'
			}
		]
	});
	expect(html).toContain('Page size unavailable');
	expect(html).toContain('FCP unavailable');
	expect(html).toContain('LCP unavailable');
	expect(html).toContain('LCP missing: limit 2500 ms (desktop)');
	expect(html).not.toContain('leaky.example');
	expect(html).not.toContain('History by commit');
});

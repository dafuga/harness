import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LoadMeter, {
	example
} from '../../../../src/built/components/shared-primitives/LoadMeter.svelte';

test('LoadMeter matches prototype example with detail lines and normal tones below 85%', () => {
	const body = render(LoadMeter, { props: example }).body;
	expect(body).toContain('data-metric="cpu" data-tone="normal"');
	expect(body).toContain('data-metric="memory" data-tone="normal"');
	expect(body).toContain('data-metric="disk" data-tone="normal"');
	expect(body).toContain('58%');
	expect(body).toContain('64%');
	expect(body).toContain('69%');
	expect(body).toContain('Busy');
	expect(body).toContain('41 of 64 GB');
	expect(body).toContain('610 GB free');
	expect(body).toContain('role="meter"');
	expect(body).toContain('aria-valuemin="0"');
	expect(body).toContain('aria-valuemax="100"');
});

test('LoadMeter uses orange warning state at 85% and above, normal below 85%', () => {
	const body = render(LoadMeter, { props: { cpu: 91, memory: 81, disk: 85 } }).body;
	expect(body).toContain('data-metric="cpu" data-tone="warning"');
	expect(body).toContain('data-metric="memory" data-tone="normal"');
	expect(body).toContain('data-metric="disk" data-tone="warning"');
	expect(body).toContain('91%');
	expect(body).toContain('Very busy');
	expect(body).toContain('aria-valuetext="91%, high"');
	expect(body).toContain('aria-valuetext="85%, high"');
});

test('LoadMeter checks exact 84.9% vs 85% boundary, CPU detail labels and clamps widths', () => {
	const body = render(LoadMeter, { props: { cpu: 84.9, memory: 112, disk: -5 } }).body;
	expect(body).toContain('data-metric="cpu" data-tone="normal"');
	expect(body).toContain('Busy');
	expect(body).toContain('data-metric="memory" data-tone="warning"');
	expect(body).toContain('width: 100%');
	expect(body).toContain('data-metric="disk" data-tone="normal"');
	expect(body).toContain('width: 0%');

	const atThreshold = render(LoadMeter, { props: { cpu: 85 } }).body;
	expect(atThreshold).toContain('data-metric="cpu" data-tone="warning"');
	expect(atThreshold).toContain('Very busy');

	const custom = render(LoadMeter, { props: { cpu: 10, cpuDetail: 'Chilled' } }).body;
	expect(custom).toContain('Chilled');
	expect(custom).not.toContain('Room to spare');
});

test('LoadMeter shows loading state without values', () => {
	const body = render(LoadMeter, {
		props: { cpu: 42, memory: 88, disk: 85, loading: true }
	}).body;
	expect(body).toContain('Loading…');
	expect(body).not.toContain('42%');
});

test('LoadMeter shows unavailable message for missing metrics and hides stale values when offline', () => {
	const partial = render(LoadMeter, { props: { cpu: 30, memory: null, disk: Number.NaN } }).body;
	expect(partial).toContain('30%');
	expect(partial).toContain('Room to spare');
	expect(partial).toContain('Not reported');
	expect(partial).toContain('data-metric="memory" data-tone="unavailable"');

	const missing = render(LoadMeter, { props: { cpu: null, memory: null, disk: null } }).body;
	expect(missing).toContain('Load metrics not reported.');

	const offline = render(LoadMeter, {
		props: { cpu: 99, memory: 99, disk: 99, offline: true }
	}).body;
	expect(offline).toContain('Current load unavailable while offline.');
	expect(offline).not.toContain('99%');
});

test('LoadMeter uses design tokens only with no literal hex colors', () => {
	const source = readFileSync(
		new URL('../../../../src/built/components/shared-primitives/LoadMeter.svelte', import.meta.url),
		'utf8'
	);
	expect(source).toContain('var(--hx-color-info)');
	expect(source).toContain('var(--hx-color-warning)');
	expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
});

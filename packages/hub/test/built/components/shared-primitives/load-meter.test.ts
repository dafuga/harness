import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LoadMeter, {
	example
} from '../../../../src/built/components/shared-primitives/LoadMeter.svelte';

test('LoadMeter uses orange warning state at 85% and above, normal below 85%', () => {
	const body = render(LoadMeter, { props: example }).body;
	expect(body).toContain('data-metric="cpu" data-tone="normal"');
	expect(body).toContain('data-metric="memory" data-tone="warning"');
	expect(body).toContain('data-metric="disk" data-tone="warning"');
	expect(body).toContain('42%');
	expect(body).toContain('88%');
	expect(body).toContain('85%');
	expect(body).toContain('aria-valuetext="85%, high"');
	expect(body).toContain('role="meter"');
	expect(body).toContain('aria-valuemin="0"');
	expect(body).toContain('aria-valuemax="100"');
});

test('LoadMeter checks exact 84.9% vs 85% boundary and clamps widths', () => {
	const body = render(LoadMeter, { props: { cpu: 84.9, memory: 112, disk: -5 } }).body;
	expect(body).toContain('data-metric="cpu" data-tone="normal"');
	expect(body).toContain('data-metric="memory" data-tone="warning"');
	expect(body).toContain('width: 100%');
	expect(body).toContain('data-metric="disk" data-tone="normal"');
	expect(body).toContain('width: 0%');
});

test('LoadMeter shows unavailable message for missing metrics and hides stale values when offline', () => {
	const partial = render(LoadMeter, { props: { cpu: 30, memory: null, disk: Number.NaN } }).body;
	expect(partial).toContain('30%');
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
	expect(source).toContain('var(--hx-color-warning)');
	expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
});

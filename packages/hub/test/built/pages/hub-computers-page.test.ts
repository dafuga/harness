import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubComputersPage, { example } from '../../../src/built/pages/HubComputersPage.svelte';

test('HubComputersPage renders populated states, workloads, mode actions and offline scrubbing', () => {
	const body = render(HubComputersPage, { props: example }).body;
	expect(body).toContain('Computers');
	expect(body).toContain('1 online · 1 draining · 1 paused · 1 offline');
	expect(body).toContain('daniel-primary-mbp');
	expect(body).toContain('dcnuc3');
	expect(body).toContain('grok-box');
	expect(body).toContain('harbor-mbp-2');
	expect(body).toContain('Slots 1 / 2');
	expect(body).toContain('Parts: hub-e2e');
	expect(body).toContain('Timers: watchdog-tick');
	expect(body).toContain('data-metric="memory" data-tone="warning"');
	expect(body).toContain('data-metric="disk" data-tone="warning"');
	expect(body).toContain('Drain');
	expect(body).toContain('Pause');
	expect(body).toContain('Resume');
	expect(body).toContain('Current load unavailable while offline.');
	expect(body).toContain('Last seen ');
	expect(body).toContain('No mode actions while offline');
	expect(body).not.toContain('99%');
});

test('HubComputersPage handles loading, empty, pending and error states without losing real rows', () => {
	const loading = render(HubComputersPage, { props: { computers: [], loading: true } }).body;
	expect(loading).toContain('Loading computers…');

	const empty = render(HubComputersPage, { props: { computers: [] } }).body;
	expect(empty).toContain('No computers reported yet.');

	const withError = render(HubComputersPage, {
		props: {
			computers: example.computers,
			errorCode: 'PAUSE_NOT_DELIVERED',
			errorMessage: 'Could not reach dcnuc3.',
			pendingComputerId: 'daniel-primary-mbp',
			pendingAction: 'pause'
		}
	}).body;
	expect(withError).toContain('role="alert"');
	expect(withError).toContain('PAUSE_NOT_DELIVERED');
	expect(withError).toContain('Could not reach dcnuc3.');
	expect(withError).toContain('Pause…');
	expect(withError).toContain('daniel-primary-mbp');
});

test('HubComputersPage follows overview rules: no inline forms and no literal hex colors', () => {
	const body = render(HubComputersPage, { props: example }).body;
	expect(body).not.toMatch(/<(form|input|select|textarea)\b/i);
	const source = readFileSync(
		new URL('../../../src/built/pages/HubComputersPage.svelte', import.meta.url),
		'utf8'
	);
	expect(source).toContain('<!-- @harness-view overview -->');
	expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
});

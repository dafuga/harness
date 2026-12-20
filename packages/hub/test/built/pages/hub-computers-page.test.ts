import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { fromHomeComputers } from '../../../src/lib/factories/ComputersFactory';
import HubComputersPage, { example } from '../../../src/built/pages/HubComputersPage.svelte';

test('HubComputersPage matches prototype summary, pills, mode actions and offline scrubbing', () => {
	const body = render(HubComputersPage, {
		props: { ...example, onModeIntent: () => {} }
	}).body;
	expect(body).toContain('data-part="ComputersPage"');
	expect(body).toContain('Computers');
	expect(body).toContain('3 online · 1 offline · 2 of 7 test slots in use');
	expect(body).toContain('daniel-primary-mbp');
	expect(body).toContain('dcnuc3');
	expect(body).toContain('grok-box');
	expect(body).toContain('harbor-mbp-2');
	expect(body).toContain('Online');
	expect(body).toContain('Draining, 2 left');
	expect(body).toContain('Paused');
	expect(body).toContain('Offline');
	expect(body).toContain('1 of 2 test slots in use');
	expect(body).toContain('hub-e2e');
	expect(body).toContain('watchdog-tick');
	expect(body).toContain('data-metric="memory" data-tone="warning"');
	expect(body).toContain('data-metric="disk" data-tone="warning"');
	expect(body).toContain('Drain');
	expect(body).toContain('Pause now');
	expect(body).toContain('Resume');
	expect(body).toContain('Nothing runs here until you resume it.');
	expect(body).toContain(
		'No readings while it is offline. It starts taking work again by itself when it is back.'
	);
	expect(body).not.toContain('99%');
	expect(body).not.toContain('Load turns orange from 85%.');
	expect(body).not.toContain('Feedback');
});

test('HubComputersPage handles loading, empty, readOnly, pending and error states without example fallback', () => {
	const loading = render(HubComputersPage, { props: { computers: [], loading: true } }).body;
	expect(loading).toContain('Loading computers…');

	const empty = render(HubComputersPage, { props: { computers: [] } }).body;
	expect(empty).toContain('No computers yet');
	expect(empty).toContain('Install Harness on a computer and connect it.');
	expect(empty).not.toContain('daniel-primary-mbp');

	const withError = render(HubComputersPage, {
		props: {
			computers: example.computers,
			errorMessage: 'Could not reach that computer. Showing its last confirmed state.',
			pendingComputerId: 'daniel-primary-mbp',
			pendingAction: 'pause',
			onRefresh: () => {},
			onModeIntent: () => {}
		}
	}).body;
	expect(withError).toContain('role="alert"');
	expect(withError).toContain('Could not reach that computer. Showing its last confirmed state.');
	expect(withError).not.toContain('PAUSE_NOT_DELIVERED');
	expect(withError).not.toContain('data-error-code');
	expect(withError).toContain('Retry');
	expect(withError).toContain('Pause…');
	expect(withError).toContain('daniel-primary-mbp');

	const nativeCards = fromHomeComputers(
		[
			{
				name: 'mac-studio',
				status: 'ok',
				agentCount: 2,
				testRunnerCount: 1,
				utilization: { actual: { cpu: 58, ram: 64 } },
				resources: { cores: 14, ramTotalMB: 65536, ramAvailableMB: 23593, diskFreeGB: 610 },
				sessions: [{ key: 's1', title: 'Review PR', origin: 'mac-studio' }]
			}
		],
		'2026-12-20T14:00:00Z'
	);
	const nativeHtml = render(HubComputersPage, {
		props: { computers: nativeCards, readOnly: true }
	}).body;
	expect(nativeHtml).toContain('mac-studio');
	expect(nativeHtml).toContain('Review PR');
	expect(nativeHtml).toContain('41 of 64 GB memory');
	expect(nativeHtml).toContain('610 GB free');
	expect(nativeHtml).toContain('1 online · 0 offline · 1 test running');
	expect(nativeHtml).not.toContain('>Drain<');
	expect(nativeHtml).not.toContain('>Pause<');
});

test('HubComputersPage follows overview rules: no inline forms, feedback or literal hex colors', () => {
	const body = render(HubComputersPage, { props: example }).body;
	expect(body).not.toMatch(/<(form|input|select|textarea)\b/i);
	const source = readFileSync(
		new URL('../../../src/built/pages/HubComputersPage.svelte', import.meta.url),
		'utf8'
	);
	expect(source).toContain('<!-- @harness-view overview -->');
	expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
	expect(source).not.toMatch(/feedback/i);
});

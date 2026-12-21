import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import {
	assembleComputerCards,
	fromHomeComputers
} from '../../../src/lib/factories/ComputersFactory';
import HubComputersPage, { example } from '../../../src/built/pages/HubComputersPage.svelte';

test('HubComputersPage matches prototype summary, pills, mode actions and offline scrubbing', () => {
	const body = render(HubComputersPage, {
		props: { ...example, onModeIntent: () => {} }
	}).body;
	expect(body).toContain('data-part="ComputersPage"');
	expect(body).toContain('Computers');
	expect(body).toContain('3 online · 1 offline · 6 of 12 test slots in use');
	expect(body).toContain('daniel-primary-mbp');
	expect(body).toContain('harbor-mbp-2');
	expect(body).toContain('greymass-nuc');
	expect(body).toContain('spare-mac-mini');
	expect(body).toContain('Main Mac, runs the Hub itself · Seen just now');
	expect(body).toContain('Second Mac, runs heavy checks · Seen just now');
	expect(body).toContain('Small server, runs background work · Seen 20 seconds ago');
	expect(body).toContain('Spare Mac, for iPhone builds · Last seen yesterday 22:14');
	expect(body).not.toContain('Last seen 2026');
	expect(body).toContain('Online');
	expect(body).toContain('Offline');
	expect(body).not.toContain('Draining');
	expect(body).not.toContain('>Paused<');
	expect(body).toContain('58%');
	expect(body).toContain('Busy');
	expect(body).toContain('41 of 64 GB');
	expect(body).toContain('610 GB free');
	expect(body).toContain('91%');
	expect(body).toContain('Very busy');
	expect(body).toContain('104 of 128 GB');
	expect(body).toContain('1,485 GB free');
	expect(body).toContain('12%');
	expect(body).toContain('Room to spare');
	expect(body).toContain('9 of 32 GB');
	expect(body).toContain('data-metric="cpu" data-tone="warning"');
	expect(body).toContain('Hub Designer');
	expect(body).toContain('Prototype of every Hub page');
	expect(body).toContain('Opus 5.5');
	expect(body).toContain('Architect');
	expect(body).toContain('Mapping pages to factories');
	expect(body).toContain('Every Hub page, three sizes');
	expect(body).toContain('Owns Tasks, Projects, Task card');
	expect(body).toContain('6 min');
	expect(body).toContain('Contracts match the code');
	expect(body).toContain('Nudge Maintainer');
	expect(body).toContain('BuildFlexity QA');
	expect(body).toContain('Sign-in security checks');
	expect(body).toContain('11 min');
	expect(body).toContain('189 files on a slow connection');
	expect(body).not.toContain('QA checklist on an iPhone simulator');
	expect(body).toContain('Show all 6');
	expect(body).toContain('2 of 4 test slots in use');
	expect(body).toContain('4 of 6 test slots in use');
	expect(body).toContain('0 of 2 test slots in use');
	expect(body).toContain('Nothing is running here now.');
	expect(body).toContain('>Drain<');
	expect(body).toContain('>Pause<');
	expect(body).not.toContain('>Resume<');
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

	const modeCards = assembleComputerCards([
		{
			id: 'dcnuc3',
			project: 'harness',
			status: 'draining',
			mode: 'draining',
			revision: 7,
			online: true,
			lastSeenAt: 1797762850000,
			load: { cpu: 64, memory: 28, disk: 71 },
			activeAgents: 1,
			activeTests: 1,
			testSlots: { used: 1, limit: 3 },
			testParts: [],
			timersOwned: []
		},
		{
			id: 'grok-box',
			project: 'harness',
			status: 'paused',
			mode: 'paused',
			revision: 2,
			online: true,
			lastSeenAt: 1797762840000,
			load: { cpu: 12, memory: 22, disk: 46 },
			activeAgents: 0,
			activeTests: 0,
			testSlots: { used: 0, limit: 2 },
			testParts: [],
			timersOwned: []
		}
	]);
	const modeHtml = render(HubComputersPage, {
		props: { computers: modeCards, onModeIntent: () => {} }
	}).body;
	expect(modeHtml).toContain('Draining, 2 left');
	expect(modeHtml).toContain('>Paused<');
	expect(modeHtml).toContain('>Resume<');
	expect(modeHtml).toContain('>Pause now<');
	expect(modeHtml).toContain('Nothing runs here until you resume it.');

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
	expect(nativeHtml).toContain('Last seen 2026-12-20 14:00 UTC');
	expect(nativeHtml).toContain('Review PR');
	expect(nativeHtml).toContain('From mac-studio');
	expect(nativeHtml).toContain('41 of 64 GB');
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

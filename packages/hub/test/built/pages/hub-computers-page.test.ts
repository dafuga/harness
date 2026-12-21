import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import {
	assembleComputerCards,
	fromHomeComputers
} from '../../../src/lib/factories/ComputersFactory';
import HubComputersPage, { example } from '../../../src/built/pages/HubComputersPage.svelte';

test('HubComputersPage matches prototype summary, hosts, pills and offline copy', () => {
	const body = render(HubComputersPage, {
		props: { ...example, onModeIntent: () => {} }
	}).body;
	expect(body).toContain('data-part="ComputersPage"');
	expect(body).toContain('Computers');
	expect(body).toContain('3 online · 1 offline · 6 of 12 test slots in use');
	for (const text of [
		'daniel-primary-mbp',
		'harbor-mbp-2',
		'greymass-nuc',
		'spare-mac-mini',
		'Main Mac, runs the Hub itself · Seen just now',
		'Second Mac, runs heavy checks · Seen just now',
		'Small server, runs background work · Seen 20 seconds ago',
		'Spare Mac, for iPhone builds · Last seen yesterday 22:14',
		'Online',
		'Offline',
		'Nothing is running here now.',
		'>Drain<',
		'>Pause<',
		'No readings while it is offline. It starts taking work again by itself when it is back.'
	])
		expect(body).toContain(text);
	expect(body).not.toContain('Last seen 2026');
	expect(body).not.toContain('Draining');
	expect(body).not.toContain('>Paused<');
	expect(body).not.toContain('>Resume<');
	expect(body).not.toContain('99%');
	expect(body).not.toContain('Feedback');
});

test('HubComputersPage renders prototype loads, run rows and slot footers', () => {
	const body = render(HubComputersPage, {
		props: { ...example, onModeIntent: () => {} }
	}).body;
	for (const text of [
		'58%',
		'Busy',
		'41 of 64 GB',
		'610 GB free',
		'91%',
		'Very busy',
		'104 of 128 GB',
		'1,485 GB free',
		'12%',
		'Room to spare',
		'9 of 32 GB',
		'data-metric="cpu" data-tone="warning"',
		'Hub Designer',
		'Prototype of every Hub page',
		'Opus 5.5',
		'Architect',
		'Every Hub page, three sizes',
		'6 min',
		'Contracts match the code',
		'Nudge Maintainer',
		'BuildFlexity QA',
		'Sign-in security checks',
		'11 min',
		'189 files on a slow connection',
		'Show all 6',
		'2 of 4 test slots in use',
		'4 of 6 test slots in use',
		'0 of 2 test slots in use'
	])
		expect(body).toContain(text);
	expect(body).not.toContain('QA checklist on an iPhone simulator');
});

test('HubComputersPage handles loading, unavailable, empty and inline error states', () => {
	const loading = render(HubComputersPage, { props: { computers: [], loading: true } }).body;
	expect(loading).toContain('Loading computers…');
	expect(loading).toContain('hx-skeleton-grid');

	const unavailable = render(HubComputersPage, {
		props: { computers: [], errorMessage: 'The main Mac is not answering.', onRefresh: () => {} }
	}).body;
	expect(unavailable).toContain('This page could not load');
	expect(unavailable).toContain('The main Mac is not answering.');
	expect(unavailable).toContain('is-primary');
	expect(unavailable).toContain('Retry');

	const empty = render(HubComputersPage, { props: { computers: [] } }).body;
	expect(empty).toContain('No computers yet');
	expect(empty).toContain('Install Harness on a computer and connect it.');
	expect(empty).not.toContain('daniel-primary-mbp');
	expect(empty).not.toContain('0 online · 0 offline');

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
	expect(withError).toContain('Retry');
	expect(withError).toContain('Pause…');
});

test('HubComputersPage handles draining, paused and read-only home cards', () => {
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
});

test('HubComputersPage handles read-only home cards without mode actions', () => {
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
	expect(nativeHtml).toContain('Last seen 2026-12-20 14:00 UTC');
	expect(nativeHtml).toContain('1 online · 0 offline · 1 test running');
	expect(nativeHtml).not.toContain('>Drain<');
});

test('HubComputersPage follows overview rules: no inline forms, feedback or literal hex colors', () => {
	const body = render(HubComputersPage, { props: example }).body;
	expect(body).not.toMatch(/<(form|input|select|textarea)\b/i);
	for (const file of [
		'../../../src/built/pages/HubComputersPage.svelte',
		'../../../src/built/pages/HubComputersPage.css',
		'../../../src/built/pages/HubComputersPage.parts.css'
	]) {
		const source = readFileSync(new URL(file, import.meta.url), 'utf8');
		expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
	}
	const source = readFileSync(
		new URL('../../../src/built/pages/HubComputersPage.svelte', import.meta.url),
		'utf8'
	);
	expect(source).toContain('<!-- @harness-view overview -->');
	expect(source).not.toMatch(/feedback/i);
});

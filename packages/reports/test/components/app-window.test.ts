import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import AppWindow from '../../src/components/projects-sessions/hub-home/AppWindow.svelte';
import {
	buildPartSelection,
	hostedPreviewKey,
	parseFrameMessage
} from '../../src/components/projects-sessions/hub-home/AppWindow';
import type { AppEnvironmentItem } from '../../src/components/projects-sessions/hub-home/BrowserBar.types';

const READY_ENV: AppEnvironmentItem = {
	id: 'staging',
	name: 'Staging',
	version: 'v2.4.0',
	address: 'https://staging.example.test/orders',
	health: 'healthy',
	state: 'ready',
	canBeOpened: 'yes'
};

describe('AppWindow helpers', () => {
	test('validates iframe message payloads strictly', () => {
		expect(parseFrameMessage({ type: 'harness:page-changed', page: ' /orders ' })).toEqual({
			kind: 'page-changed',
			page: '/orders'
		});
		expect(
			parseFrameMessage({
				type: 'harness:part-selected',
				part: 'OrderHeader',
				label: 'Order header',
				page: '/orders'
			})
		).toEqual({
			kind: 'part-selected',
			part: 'OrderHeader',
			label: 'Order header',
			page: '/orders'
		});
		expect(parseFrameMessage({ type: 'harness:page-changed', page: '   ' })).toBeNull();
		expect(parseFrameMessage({ type: 'unknown', part: 'X' })).toBeNull();
		expect(parseFrameMessage(null)).toBeNull();
	});

	test('tags part selections with environment and version', () => {
		expect(
			buildPartSelection({ part: 'OrderHeader', page: '/orders' }, 'staging', 'v2.4.0')
		).toEqual({
			part: 'OrderHeader',
			page: '/orders',
			environmentId: 'staging',
			version: 'v2.4.0'
		});
	});
});

describe('AppWindow embedding', () => {
	test('shows empty state without iframe when no environment is selected', () => {
		const html = render(AppWindow, { props: {} }).body;
		expect(html).toContain('No environment selected.');
		expect(html).not.toContain('<iframe');
	});

	test('renders strictly sandboxed iframe for allowed HTTPS environment', () => {
		const html = render(AppWindow, {
			props: {
				environment: READY_ENV,
				allowedHosts: ['staging.example.test'],
				screenSize: 'phone',
				commentMode: true,
				parts: [{ id: 'OrderHeader', label: 'Order header' }],
				onPartSelect: () => {}
			}
		}).body;
		expect(html).toContain('<iframe');
		expect(html).toContain('sandbox="allow-scripts allow-forms allow-same-origin"');
		expect(html).not.toContain('allow-top-navigation');
		expect(html).toContain('referrerpolicy="no-referrer"');
		expect(html).toContain('data-screen-size="phone"');
		expect(html).toContain('Comment mode active');
		expect(html).toContain('Order header');
	});
});

describe('AppWindow safety states', () => {
	test('blocks iframe on embedded credentials, insecure scheme, and disallowed host', () => {
		const credHtml = render(AppWindow, {
			props: {
				environment: { ...READY_ENV, address: 'https://bot:secret-token@staging.example.test/' }
			}
		}).body;
		expect(credHtml).not.toContain('<iframe');
		expect(credHtml).not.toContain('secret-token');
		expect(credHtml).toContain('embedded credentials');

		const httpHtml = render(AppWindow, {
			props: { environment: { ...READY_ENV, address: 'http://staging.example.test/' } }
		}).body;
		expect(httpHtml).not.toContain('<iframe');
		expect(httpHtml).toContain('only HTTPS');

		const hostHtml = render(AppWindow, {
			props: { environment: READY_ENV, allowedHosts: ['other.example.test'] }
		}).body;
		expect(hostHtml).not.toContain('<iframe');
		expect(hostHtml).toContain('not allowed for this project');
	});

	test('handles asleep, not-live, and secure-browser states without embedding', () => {
		const asleep = render(AppWindow, {
			props: {
				environment: { ...READY_ENV, state: 'asleep', canBeOpened: 'asleep' },
				onStartEnvironment: () => {}
			}
		}).body;
		expect(asleep).not.toContain('<iframe');
		expect(asleep).toContain('Asleep');
		expect(asleep).toContain('Start environment');

		const notLive = render(AppWindow, {
			props: { environment: { ...READY_ENV, state: 'not-live', canBeOpened: 'not-live' } }
		}).body;
		expect(notLive).not.toContain('<iframe');
		expect(notLive).toContain('Not live');

		const secure = render(AppWindow, {
			props: {
				environment: READY_ENV,
				openInSecureBrowser: true,
				onOpenSecureBrowser: () => {}
			}
		}).body;
		expect(secure).not.toContain('<iframe');
		expect(secure).toContain('Open in secure browser');
		expect(secure).toContain('comments stay attached');
	});
});

test('the current Hub renders locally only for its exact origin, project and build', () => {
	const origin = 'https://staging.example.test';
	const hosted = { projectId: 'harness', version: READY_ENV.version, origin, component: AppWindow };
	function view(projectId = 'harness', address = origin, version = READY_ENV.version) {
		return render(AppWindow, {
			context: new Map([[hostedPreviewKey, hosted]]),
			props: { projectId, environment: { ...READY_ENV, address, version } }
		}).body;
	}
	expect(view()).toContain('aw-hosted');
	expect(view()).not.toContain('<iframe');
	expect(view('other')).not.toContain('aw-hosted');
	expect(view('harness', origin + '/orders')).not.toContain('aw-hosted');
	expect(view('harness', 'https://elsewhere.example.test')).not.toContain('aw-hosted');
	expect(view('harness', origin, 'old')).not.toContain('aw-hosted');
});

test('Compare forwards only bounded motion to the approved frame origin', async () => {
	const { sendPreviewMotion } =
		await import('../../src/components/projects-sessions/hub-home/AppWindow');
	const messages: unknown[] = [];
	const frame = { postMessage: (data: unknown, origin: string) => messages.push([data, origin]) };
	const origin = 'https://staging.example.test';
	for (const page of ['//other.site', '?token=anything', '../', ''])
		sendPreviewMotion(frame, origin, { page });
	for (const scroll of [NaN, -1, 1.1, Infinity]) sendPreviewMotion(frame, origin, { scroll });
	sendPreviewMotion(frame, origin, { page: 'tasks' });
	sendPreviewMotion(frame, origin, { scroll: 0.75 });
	expect(messages).toEqual([
		[{ type: 'harness:navigate', page: 'tasks' }, origin],
		[{ type: 'harness:scroll', scroll: 0.75 }, origin]
	]);
	expect(parseFrameMessage({ type: 'harness:scrolled', scroll: 0.4 })).toEqual({
		kind: 'scrolled',
		scroll: 0.4
	});
	expect(parseFrameMessage({ type: 'harness:scrolled', scroll: 2 })).toBeNull();
});

test('retrying an unconfirmed comparison keeps the same request until the target or text changes', async () => {
	const { AppPageControls } =
		await import('../../src/components/projects-sessions/hub-home/appPageControls.svelte');
	const controls = new AppPageControls();
	const keys: string[] = [];
	const scope = 'alpha::staging::v2';
	const reference = { note: 'A vs B', version: 'b:123', page: 'home' };
	const next = { ...reference, version: 'b:456' };
	controls.drafts[scope] = 'Adjust the margin';
	const send = async (_text: string, key: string) => {
		keys.push(key);
		if (keys.length < 4) throw new Error('No confirmation');
		return 'shared' as const;
	};
	await controls.submit(send, scope, reference);
	await controls.submit(send, scope, reference);
	expect(keys[1]).toBe(keys[0]);
	expect(controls.activeComparison[scope]).toBeUndefined();
	await controls.submit(send, scope, next);
	expect(keys[2]).not.toBe(keys[1]);
	controls.drafts[scope] = 'Adjust the border';
	await controls.submit(send, scope, next);
	expect(keys[3]).not.toBe(keys[2]);
	expect(controls.activeComparison[scope]).toBe(keys[3]);
	expect(controls.activeComparison['another::staging::v2']).toBeUndefined();
	expect(controls.drafts[scope]).toBe('');
	controls.drafts[scope] = 'Adjust the border';
	await controls.submit(send, scope, next);
	expect(keys[4]).not.toBe(keys[3]);
});

test('AppWindow renders phone frame, browser URL chrome, console view, and disables comment strip with labels', () => {
	const phoneHtml = render(AppWindow, {
		props: {
			environment: READY_ENV,
			allowedHosts: ['staging.example.test'],
			commentMode: true,
			labelsOn: true,
			platform: { id: 'ios', name: 'iOS', status: 'Live', hasUi: true }
		}
	}).body;
	expect(phoneHtml).toContain('plf-ios');
	expect(phoneHtml).toContain('9:41');
	expect(phoneHtml).toContain('data-labels-on="true"');
	expect(phoneHtml).not.toContain('Comment mode active');

	const webHtml = render(AppWindow, {
		props: {
			environment: READY_ENV,
			allowedHosts: ['staging.example.test'],
			currentPage: 'Downloads',
			urlHost: 'app.buildflexity.example',
			platform: { id: 'web', name: 'Web', status: 'Live', hasUi: true }
		}
	}).body;
	expect(webHtml).toContain('app.buildflexity.example/downloads');

	const cliHtml = render(AppWindow, {
		props: {
			environment: READY_ENV,
			pageName: 'HomePage',
			platform: { id: 'cli', name: 'Command line', status: 'Live', hasUi: false },
			partPlacements: [
				{ id: 'AgentsServerFactory', description: 'Agents', runsOn: ['cli'], buildState: 'built' },
				{ id: 'NumberTile', description: 'Number tile', runsOn: ['ios'] }
			],
			endpoints: ['POST /sync/starts/poll']
		}
	}).body;
	expect(cliHtml).not.toContain('<iframe');
	expect(cliHtml).toContain('$ harness parts HomePage --on cli');
	expect(cliHtml).toContain('AgentsServerFactory');
	expect(cliHtml).toContain('POST /sync/starts/poll');
	expect(cliHtml).toContain('Not here');
	expect(cliHtml).toContain('NumberTile');
});

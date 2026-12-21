import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import AppWindow from '../../src/components/projects-sessions/hub-home/AppWindow.svelte';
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

describe('AppWindow platform frames and labels', () => {
	test('renders phone frame and disables comment strip while labels are active', () => {
		const html = render(AppWindow, {
			props: {
				environment: READY_ENV,
				allowedHosts: ['staging.example.test'],
				commentMode: true,
				labelsOn: true,
				platform: { id: 'ios', name: 'iOS', status: 'Live', hasUi: true }
			}
		}).body;
		expect(html).toContain('plf-ios');
		expect(html).toContain('9:41');
		expect(html).toContain('data-labels-on="true"');
		expect(html).not.toContain('Comment mode active');
	});

	test('renders web browser URL pill and CLI console view', () => {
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
					{
						id: 'AgentsServerFactory',
						description: 'Agents',
						runsOn: ['cli'],
						buildState: 'built'
					},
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
});

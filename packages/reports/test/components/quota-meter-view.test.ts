import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import { sharedProps, view, native } from './hub-personal-workspace.fixture';
import QuotaMeter from '../../src/components/projects-sessions/hub-home/QuotaMeter.svelte';

test('quota has an accessible unavailable state with no fabricated percentage', () => {
	const { body } = render(QuotaMeter, { props: { quota: null, now: 0 } });
	expect(body).toContain('Quota, Not measured');
	expect(body).not.toContain('>0%');
});

test('a low weekly allowance is shown separately from a session reset', () => {
	const { body } = render(QuotaMeter, {
		props: {
			now: 100,
			quota: [
				{
					id: 'a',
					provider: 'claude',
					account: 'private-name',
					plan: null,
					credits: null,
					readAt: new Date(1).toISOString(),
					history: [],
					agents: [],
					limits: [
						{ id: 'weekly', label: 'Weekly', left: 12, resetsAt: null },
						{ id: 'session', label: '5-hour', left: 79, resetsAt: new Date(60000).toISOString() }
					]
				}
			]
		}
	});
	expect(body).toContain('Quota, 12% left, low');
	expect(body).toContain('79%');
	expect(body).toContain('Claude');
	expect(body).not.toContain('private-name');
});

test('native and non-owner quota summaries keep the unavailable message', () => {
	for (const context of [{ native }, { owner: false }]) {
		const { body } = render(HubPersonalWorkspace, {
			props: { ...sharedProps, view: { ...view, ...context, quotaConnected: false } }
		});
		expect(body).not.toContain('Connect subscriptions in the Harness Mac app.');
	}
});

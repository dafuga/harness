import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import { sharedProps, view, native } from './hub-personal-workspace.fixture';
import QuotaMeter from '../../src/components/projects-sessions/hub-home/QuotaMeter.svelte';

test('quota has an accessible unavailable state with no fabricated percentage', () => {
	const { body } = render(QuotaMeter, { props: { quota: null, now: 0 } });
	expect(body).toContain('data-part="QuotaMeter"');
	expect(body).toContain('Quota, Not measured');
	expect(body).not.toContain('>0%');
	for (const name of ['Claude', 'Codex', 'Gemini', 'Meta']) {
		expect(body).toContain(`${name} · Not measured`);
		expect(body).toContain(`No reading available for ${name}.`);
	}
});

test('quota loading and unavailable states render distinctly on the trigger button', () => {
	const empty = render(QuotaMeter, { props: { quota: [], now: 0 } }).body;
	const loading = render(QuotaMeter, { props: { quota: null, now: 0, loading: true } }).body;
	const unavailable = render(QuotaMeter, {
		props: { quota: null, now: 0, unavailable: true }
	}).body;
	expect(empty).toContain('data-state="empty"');
	expect(empty).toContain('Not measured');
	expect(loading).toContain('data-state="loading"');
	expect(loading).toContain('Loading…');
	expect(loading).toContain('Quota, loading');
	expect(unavailable).toContain('data-state="unavailable"');
	expect(unavailable).toContain('Unavailable');
	expect(unavailable).toContain('Quota, unavailable');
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
	expect(body).toContain('aria-label="This week left"');
	expect(body).toContain('aria-label="5 hours left"');
	expect(body).toContain('aria-valuenow="12"');
	expect(body).toContain('>Low<');
	expect(body).toContain('Claude');
	expect(body).toContain('Codex · Not measured');
	expect(body).toContain('Gemini · Not measured');
	expect(body).toContain('Meta · Not measured');
	expect(body).not.toContain('private-name');
});

test('Meta, stale and unmeasured provider rows render distinct statuses', () => {
	const now = Date.parse('2026-12-19T18:00:00Z');
	const { body } = render(QuotaMeter, {
		props: {
			now,
			quota: [
				{
					id: 'm',
					provider: 'meta',
					account: null,
					plan: null,
					credits: null,
					readAt: new Date(now).toISOString(),
					history: [],
					agents: [],
					limits: [{ id: 'weekly', label: 'Weekly', left: 64, resetsAt: null }]
				},
				{
					id: 'c',
					provider: 'codex',
					account: null,
					plan: null,
					credits: null,
					readAt: new Date(now - 3_600_001).toISOString(),
					history: [],
					agents: [],
					limits: [{ id: 'weekly', label: 'Weekly', left: 90, resetsAt: null }]
				},
				{
					id: 'g',
					provider: 'gemini',
					account: null,
					plan: null,
					credits: null,
					readAt: new Date(now).toISOString(),
					history: [],
					agents: [],
					limits: []
				}
			]
		}
	});
	expect(body).toContain('64%');
	expect(body).toContain('Meta');
	expect(body).not.toContain('Meta · Not measured');
	expect(body).toContain('Codex · Stale');
	expect(body).toContain('Gemini · Not measured');
	expect(body).toContain('Claude · Not measured');
});

test('native and non-owner quota summaries keep the unavailable message', () => {
	for (const context of [{ native }, { owner: false }]) {
		const { body } = render(HubPersonalWorkspace, {
			props: { ...sharedProps, view: { ...view, ...context, quotaConnected: false } }
		});
		expect(body).not.toContain('Connect subscriptions in the Harness Mac app.');
	}
});

test('the trigger shows only the ring and keeps the percent in its accessible name', () => {
	const { body } = render(QuotaMeter, {
		props: {
			now: 100,
			quota: [
				{
					id: 'a',
					provider: 'claude',
					account: null,
					plan: null,
					credits: null,
					readAt: new Date(1).toISOString(),
					history: [],
					agents: [],
					limits: [{ id: 'weekly', label: 'Weekly', left: 60, resetsAt: null }]
				}
			]
		}
	});
	const trigger = body.match(/<(\w[\w-]*)[^>]*data-part="QuotaMeter"[\s\S]*?<\/\1>/)?.[0] ?? '';
	expect(trigger).toContain('aria-label="Quota, 60% left"');
	expect(trigger.replace(/<[^>]*>/g, '').replace(/<!--.*?-->/g, '').trim()).toBe('');
});

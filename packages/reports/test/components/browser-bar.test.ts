import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import BrowserBar from '../../src/components/projects-sessions/hub-home/BrowserBar.svelte';
import {
	describeUrlRejection,
	environmentBadge,
	sanitizeAppUrl
} from '../../src/components/projects-sessions/hub-home/BrowserBar';
import type { AppEnvironmentItem } from '../../src/components/projects-sessions/hub-home/BrowserBar.types';

const SAMPLE_ENVS: AppEnvironmentItem[] = [
	{
		id: 'staging',
		name: 'Staging',
		version: 'v2.4.0',
		address: 'https://staging.example.test/app?token=hidden#frag',
		health: 'healthy',
		state: 'ready',
		canBeOpened: 'yes',
		openComments: 3
	},
	{
		id: 'production',
		name: 'Production',
		version: 'v2.3.9',
		address: 'https://prod.example.test/',
		health: 'degraded',
		state: 'ready',
		canBeOpened: 'yes',
		openComments: 1
	},
	{
		id: 'preview',
		name: 'Preview',
		version: 'v2.5.0-rc1',
		address: null,
		health: 'asleep',
		state: 'asleep',
		canBeOpened: 'asleep'
	}
];

describe('sanitizeAppUrl', () => {
	test('accepts HTTPS URLs and strips query/fragment from display', () => {
		const res = sanitizeAppUrl('https://staging.example.test/app?token=secret#section', [
			'staging.example.test'
		]);
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		expect(res.origin).toBe('https://staging.example.test');
		expect(res.display).toBe('https://staging.example.test/app');
		expect(res.display).not.toContain('secret');
		expect(res.display).not.toContain('#section');
	});

	test('rejects insecure, credentialed, malformed, and blocked-host URLs', () => {
		expect(sanitizeAppUrl('http://example.test')).toEqual({ ok: false, reason: 'insecure' });
		expect(sanitizeAppUrl('javascript:alert(1)')).toEqual({ ok: false, reason: 'insecure' });
		expect(sanitizeAppUrl('https://alice:hunter2@example.test/app')).toEqual({
			ok: false,
			reason: 'credentials'
		});
		expect(sanitizeAppUrl('https://bad url.test')).toEqual({ ok: false, reason: 'invalid' });
		expect(sanitizeAppUrl('https://evil.example.test', ['staging.example.test'])).toEqual({
			ok: false,
			reason: 'host-blocked'
		});
		expect(sanitizeAppUrl(null)).toEqual({ ok: false, reason: 'missing' });
	});
});

describe('BrowserBar', () => {
	test('shows empty state when no environments exist', () => {
		const html = render(BrowserBar, { props: { environments: [] } }).body;
		expect(html).toContain('No environments available for this project.');
		expect(html).not.toContain('Staging');
	});

	test('renders environments, health badges, version, and scoped comment counts', () => {
		const html = render(BrowserBar, {
			props: {
				environments: SAMPLE_ENVS,
				selectedEnvironmentId: 'staging',
				openCommentsByEnvironment: { staging: 5, production: 0 },
				onPickEnvironment: () => {},
				onReload: () => {}
			}
		}).body;
		expect(html).toContain('Staging');
		expect(html).toContain('Production');
		expect(html).toContain('Preview');
		expect(html).toContain('v2.4.0');
		expect(html).toContain('5 open comments');
		expect(html).toContain('staging.example.test/app');
		expect(html).not.toContain('token=hidden');
		expect(html).toContain('aria-label="Load again"');
		expect(html).toContain('bb-env-chip');
	});

	test('never leaks embedded credentials in DOM output', () => {
		const secretEnv: AppEnvironmentItem = {
			id: 'dev',
			name: 'Dev',
			version: 'v1.0.0',
			address: 'https://deploy-user:super-secret-pass@dev.example.test/admin',
			state: 'ready',
			canBeOpened: 'yes'
		};
		const html = render(BrowserBar, { props: { environments: [secretEnv] } }).body;
		expect(html).toContain(describeUrlRejection('credentials'));
		expect(html).not.toContain('deploy-user');
		expect(html).not.toContain('super-secret-pass');
		expect(environmentBadge(secretEnv).label).toBe('Ready');
	});
});

describe('BrowserBar environment dot state', () => {
	test('maps environment dot state truthfully for asleep, awake, and unknown', () => {
		const asleepEnv: AppEnvironmentItem = {
			id: 'staging',
			name: 'Staging',
			version: 'v1.0',
			address: 'https://staging.example.test',
			state: 'asleep',
			canBeOpened: 'asleep'
		};
		const awakeEnv: AppEnvironmentItem = {
			id: 'prod',
			name: 'Production',
			version: 'v1.0',
			address: 'https://prod.example.test',
			state: 'ready',
			health: 'healthy',
			canBeOpened: 'yes'
		};
		const unknownEnv = {
			id: 'dev',
			name: 'Dev',
			version: 'v1.0',
			address: 'https://dev.example.test',
			state: 'mystery' as AppEnvironmentItem['state'],
			canBeOpened: 'yes' as const
		};

		expect(environmentBadge(asleepEnv).state).toBe('paused');
		expect(environmentBadge(awakeEnv).state).toBe('ready');
		expect(environmentBadge(unknownEnv).state).toBe('unknown');

		const asleepHtml = render(BrowserBar, {
			props: { environments: [asleepEnv], selectedEnvironmentId: 'staging' }
		}).body;
		const awakeHtml = render(BrowserBar, {
			props: { environments: [awakeEnv], selectedEnvironmentId: 'prod' }
		}).body;
		const unknownHtml = render(BrowserBar, {
			props: { environments: [unknownEnv], selectedEnvironmentId: 'dev' }
		}).body;
		expect(asleepHtml).toContain('class="bb-dot" data-state="paused"');
		expect(awakeHtml).toContain('class="bb-dot" data-state="ready"');
		expect(unknownHtml).toContain('class="bb-dot" data-state="unknown"');

		const css = readFileSync(
			new URL('../../src/components/projects-sessions/hub-home/BrowserBar.css', import.meta.url),
			'utf8'
		);
		expect(css).not.toMatch(/\.bb-dot\s*\{[^}]*--hx-color-success/);
		expect(css).toMatch(/\.bb-dot\[data-state='ready'\]\s*\{[^}]*--hx-color-success/);
		expect(css).toMatch(/\.bb-dot\[data-state='paused'\][^}]*--hx-color-warning/);
	});
});

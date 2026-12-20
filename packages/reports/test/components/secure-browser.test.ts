import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SecureBrowser from '../../src/components/projects-sessions/hub-home/SecureBrowser.svelte';

test('missing or non-HTTPS sites show unavailable state without rendering links or iframes', () => {
	for (const site of [
		'',
		'http://example.test/login',
		'javascript:alert(1)',
		'data:text/html,<script>alert(1)</script>',
		'https://user:pass@example.test/login'
	]) {
		const { body } = render(SecureBrowser, {
			props: { site, timeLeft: 90, onHandBack: () => {}, onStop: () => {} }
		});
		expect(body).toContain('Secure browser unavailable.');
		expect(body).not.toContain('<iframe');
		expect(body).not.toContain('Hand back');
	}
});

test('valid HTTPS site strips query and fragment while showing privacy notice and actions', () => {
	const { body } = render(SecureBrowser, {
		props: {
			site: 'https://auth.example.test/login?code=secret-query#frag',
			timeLeft: 125,
			computerLabel: 'synthetic-mac',
			taskTitle: 'Synthetic sign-in check',
			onHandBack: () => {},
			onStop: () => {}
		}
	});
	expect(body).toContain('https://auth.example.test/login');
	expect(body).toContain('2m 5s left');
	expect(body).toContain('The agent cannot watch this browser step.');
	expect(body).toContain('Hand back');
	expect(body).toContain('Stop');
	expect(body).not.toContain('secret-query');
	expect(body).not.toContain('#frag');
	expect(body).not.toContain('<iframe');
});

test('computer-off, expired, and unknown states fail closed and disable actions', () => {
	const off = render(SecureBrowser, {
		props: {
			site: 'https://auth.example.test/login',
			timeLeft: 120,
			status: 'computer-off',
			onHandBack: () => {},
			onStop: () => {}
		}
	}).body;
	expect(off).toContain('The browser computer is off. Nothing was changed.');
	expect(off).toContain('Computer off');
	expect(off.match(/disabled=""/g)?.length ?? 0).toBe(2);

	const expired = render(SecureBrowser, {
		props: {
			site: 'https://auth.example.test/login',
			timeLeft: 0,
			status: 'active',
			onHandBack: () => {},
			onStop: () => {}
		}
	}).body;
	expect(expired).toContain('This sign-in window expired.');
	expect(expired).toMatch(/disabled=""[^>]*>\s*Hand back/);

	const unknown = render(SecureBrowser, {
		props: {
			site: 'https://auth.example.test/login',
			timeLeft: Number.NaN,
			status: 'unexpected-state',
			onHandBack: () => {},
			onStop: () => {}
		}
	}).body;
	expect(unknown).toContain('Browser session status unavailable.');
	expect(unknown).toContain('data-tone="neutral"');
	expect(unknown).not.toContain('In your control');
	expect(unknown.match(/disabled=""/g)?.length ?? 0).toBe(2);
});

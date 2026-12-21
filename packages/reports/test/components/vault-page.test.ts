import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import VaultPage from '../../src/components/projects-sessions/hub-home/VaultPage.svelte';

const privacy = 'Agents never see a password, card or key.';
const sampleRequests = [
	{
		id: 'p1',
		agent: 'Release Agent',
		task: 'Sign in to GitHub',
		status: 'pending',
		time: '12:04'
	},
	{
		id: 'h1',
		agent: 'Billing Agent',
		task: 'Approve console login',
		status: 'approved',
		time: '11:30',
		outcome: 'approved'
	},
	{
		id: 'h2',
		agent: 'Ops Agent',
		task: 'Legacy import',
		status: 'denied',
		time: '10:15',
		outcome: 'expired'
	}
];

test('an unconnected, unpaired, or malformed count never reports an empty inbox', () => {
	for (const props of [
		{},
		{ pending: 0, paired: false },
		{ pending: 2, paired: false, open: () => {} },
		{ pending: -1 },
		{ pending: 1.5 },
		{ pending: Number.POSITIVE_INFINITY }
	]) {
		const page = render(VaultPage, { props }).body;
		expect(page).toContain('Request count unavailable');
		expect(page).toContain(privacy);
		expect(page).not.toContain('Nothing is waiting');
		if (props.paired === false || props.open === undefined) expect(page).not.toContain('<button');
	}
});

test('a reported count uses the actual device handoff and singular/plural guidance', () => {
	const empty = render(VaultPage, { props: { pending: 0 } }).body;
	expect(empty).toContain('Nothing is waiting');
	expect(empty).toContain(privacy);

	const single = render(VaultPage, { props: { pending: 1 } }).body;
	expect(single).toContain('1 request waiting for review.');
	expect(single).toContain('Review this request in Vault on your paired iPhone.');
	expect(single).not.toContain('<button');

	const multiple = render(VaultPage, { props: { pending: 2 } }).body;
	expect(multiple).toContain('Review these requests in Vault on your paired iPhone.');

	const handoff = render(VaultPage, { props: { pending: 2, open: () => {} } }).body;
	expect(handoff).toContain('2 requests waiting for review.');
	expect(handoff).toContain('Open Vault');
	expect(handoff).not.toContain('Review these requests');
});

test('authorized views render redacted pending and history rows with no web approvals', () => {
	const pending = render(VaultPage, {
		props: {
			pending: 1,
			paired: true,
			authorized: true,
			requests: sampleRequests,
			open: () => {}
		}
	}).body;
	expect(pending).toContain('Pending (1)');
	expect(pending).toContain('History (2)');
	expect(pending).toContain('Sign in to GitHub');
	expect(pending).toContain('Release Agent');
	expect(pending).toContain('Review on iPhone');
	expect(pending).not.toContain('Approve console login');
	expect(pending).not.toMatch(/>Approve</i);
	expect(pending).not.toMatch(/>Deny</i);

	const history = render(VaultPage, {
		props: {
			pending: 1,
			paired: true,
			authorized: true,
			requests: sampleRequests,
			initialTab: 'history',
			open: () => {}
		}
	}).body;
	expect(history).toContain('Approve console login');
	expect(history).toContain('Approved on iPhone');
	expect(history).toContain('Legacy import');
	expect(history).toContain('Expired');
	expect(history).not.toContain('Sign in to GitHub');
	expect(history).not.toContain('Review on iPhone');
});

test('unauthorized or unpaired request feeds leak no rows, secrets, or launch buttons', () => {
	const sensitive = [
		{
			id: 's1',
			agent: 'Bearer topsecret',
			task: 'Use sk-1234567890abcdef password=hunter2 4111111111111111',
			status: 'pending',
			password: 'never-expose-password',
			secret: 'never-expose-secret',
			token: 'never-expose-token',
			body: 'never-expose-body'
		}
	];
	for (const extra of [{}, { authorized: false }, { authorized: true, paired: false }]) {
		const blocked = render(VaultPage, {
			props: { ...extra, pending: 1, requests: sensitive, open: () => {} }
		}).body;
		expect(blocked).not.toContain('topsecret');
		expect(blocked).not.toContain('sk-1234567890abcdef');
		expect(blocked).not.toContain('never-expose-');
		expect(blocked).not.toContain('Review on iPhone');
		if (extra.authorized === false || extra.paired === false) {
			expect(blocked).not.toContain('Open Vault');
			expect(blocked).toContain('Request count unavailable');
		}
		expect(blocked).toContain(
			extra.paired === false
				? 'Pair your iPhone in Vault to view requests.'
				: 'Authorize on your paired iPhone to view Vault requests.'
		);
	}

	const redacted = render(VaultPage, {
		props: { authorized: true, paired: true, requests: sensitive }
	}).body;
	expect(redacted).toContain('[redacted]');
	for (const forbidden of [
		'topsecret',
		'sk-1234567890abcdef',
		'hunter2',
		'4111111111111111',
		'never-expose-password',
		'never-expose-secret',
		'never-expose-token',
		'never-expose-body'
	]) {
		expect(redacted).not.toContain(forbidden);
	}
});

test('empty, loading, and error states use explicit status messages', () => {
	const empty = render(VaultPage, {
		props: { pending: 0, paired: true, authorized: true, requests: [] }
	}).body;
	expect(empty).toContain('No pending requests waiting on your iPhone.');

	const loading = render(VaultPage, { props: { loading: true } }).body;
	expect(loading).toContain('aria-busy="true"');
	expect(loading).toContain('Loading redacted Vault requests');
	expect(loading).toContain('vp-skeleton-grid');

	const failed = render(VaultPage, {
		props: { error: 'Vault status timed out.', onRetry: () => {} }
	}).body;
	expect(failed).toContain('role="alert"');
	expect(failed).toContain('This page could not load');
	expect(failed).toContain('Vault status timed out.');
	expect(failed).toContain('Try again');
});

test('saved logins and recent decisions render only when authorized and redact sensitive text', () => {
	const savedLogins = [
		{
			id: 'gh',
			title: 'GitHub',
			description: 'Agents can sign in, never see the password',
			lastUsed: 'Used today',
			enabled: true
		},
		{
			id: 'secret',
			title: 'API Bearer topsecret',
			description: 'password=hunter2',
			enabled: false
		}
	];
	const recentDecisions = [
		{ id: 'd1', task: 'Slack sign-in', status: 'approved', time: 'Yesterday 16:20' },
		{ id: 'd2', task: 'Payment card', status: 'denied', time: 'Thu 17 Dec 13:10' }
	];
	const hidden = render(VaultPage, {
		props: { paired: true, authorized: false, savedLogins, recentDecisions }
	}).body;
	expect(hidden).not.toContain('Saved logins and cards');
	expect(hidden).not.toContain('Recent decisions');
	expect(hidden).not.toContain('Slack sign-in');

	const shown = render(VaultPage, {
		props: { paired: true, authorized: true, savedLogins, recentDecisions }
	}).body;
	expect(shown).toContain('Saved logins and cards');
	expect(shown).toContain('Recent decisions');
	expect(shown).toContain('GitHub');
	expect(shown).toContain('Slack sign-in');
	expect(shown).toContain('Payment card');
	expect(shown).toContain('[redacted]');
	expect(shown).not.toContain('topsecret');
	expect(shown).not.toContain('hunter2');
});

test('pending-only Vault omits the empty history tab while retaining review', () => {
	const props = { pending: 1, paired: true, authorized: true, requests: sampleRequests.slice(0, 1) };
	const { body } = render(VaultPage, { props: { ...props, open: () => {} } });
	expect(body).not.toContain('role="tablist"');
	expect(body).toContain('Review');
});

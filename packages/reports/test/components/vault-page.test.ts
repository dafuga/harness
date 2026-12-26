import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import VaultPage from '../../src/components/projects-sessions/hub-home/VaultPage.svelte';

const privacy = 'Agents never see a password, card or key.';
const sampleRequests = [
	{
		id: 'p1', title: 'GitHub sign-in', site: 'github.com', agent: 'Release Agent',
		task: 'Check repository status', status: 'pending', time: '14 min'
	},
	{
		id: 'h1', title: 'Slack sign-in', site: 'bluefern.slack.example', agent: 'Release Agent',
		task: 'Post release summary', status: 'approved', day: 'Today', time: '11:20', outcome: 'approved'
	},
	{
		id: 'h2', title: 'Payment card', site: 'billing.example.test', agent: 'Ops Agent',
		task: 'Pay the monthly fee', status: 'denied', day: 'Yesterday', time: '09:40', outcome: 'expired'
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

test('authorized views render three tabs (Requests, Passwords and cards, History) with no web approvals', () => {
	const pending = render(VaultPage, {
		props: { pending: 1, paired: true, authorized: true, requests: sampleRequests, open: () => {} }
	}).body;
	expect(pending).toContain('role="tablist"');
	expect(pending).toContain('Requests 1');
	expect(pending).toContain('Passwords and cards');
	expect(pending).toContain('History');
	expect(pending).toContain('GitHub sign-in');
	expect(pending).toContain('Approve on iPhone');
	expect(pending).not.toContain('Slack sign-in');
	expect(pending).not.toMatch(/>Approve</i);
	expect(pending).not.toMatch(/>Deny</i);

	const history = render(VaultPage, {
		props: {
			pending: 1, paired: true, authorized: true, requests: sampleRequests,
			initialTab: 'history', open: () => {}
		}
	}).body;
	expect(history).toContain('Today');
	expect(history).toContain('Yesterday');
	expect(history).toContain('Slack sign-in');
	expect(history).toContain('Approved');
	expect(history).toContain('Payment card');
	expect(history).toContain('No answer');
	expect(history).not.toContain('GitHub sign-in');
});

test('defaults to Passwords and cards when no requests are pending', () => {
	const saved = render(VaultPage, {
		props: {
			pending: 0, paired: true, authorized: true, requests: sampleRequests.slice(1),
			savedLogins: [
				{ id: 'gh', title: 'GitHub', site: 'github.com', description: 'user@example.test', enabled: true }
			],
			savedCards: [{ id: 'c1', label: 'Company card', last4: '1881', usedFirst: true }]
		}
	}).body;
	expect(saved).toContain('Find a login or card');
	expect(saved).toContain('Logins');
	expect(saved).toContain('GitHub');
	expect(saved).toContain('Cards');
	expect(saved).toContain('Company card');
	expect(saved).toContain('1881');
	expect(saved).toContain('On your iPhone');
});

test('unauthorized or unpaired request feeds leak no rows, secrets, or launch buttons', () => {
	const sensitive = [
		{
			id: 's1', agent: 'Bearer topsecret',
			task: 'Use sk-1234567890abcdef password=hunter2 4111111111111111',
			status: 'pending', password: 'never-expose-password', secret: 'never-expose-secret'
		}
	];
	for (const extra of [{}, { authorized: false }, { authorized: true, paired: false }]) {
		const blocked = render(VaultPage, {
			props: { ...extra, pending: 1, requests: sensitive, open: () => {} }
		}).body;
		expect(blocked).not.toContain('topsecret');
		expect(blocked).not.toContain('sk-1234567890abcdef');
		expect(blocked).not.toContain('never-expose-');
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
	for (const forbidden of ['topsecret', 'sk-1234567890abcdef', 'hunter2', '4111111111111111']) {
		expect(redacted).not.toContain(forbidden);
	}
});

test('empty, loading, and error states use explicit status messages', () => {
	const empty = render(VaultPage, {
		props: { pending: 0, paired: true, authorized: true, requests: [], initialTab: 'requests' }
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
	expect(failed).toContain('Try again');
});

test('saved logins, cards and history redact sensitive text and stay hidden when unauthorized', () => {
	const savedLogins = [
		{ id: 'gh', title: 'GitHub', description: 'user@example.test', lastUsed: 'Used today', enabled: true },
		{ id: 'secret', title: 'API Bearer topsecret', description: 'password=hunter2', enabled: false }
	];
	const savedCards = [{ id: 'card-1', label: 'Company card', last4: '4111111111111881', usedFirst: true }];
	const recentDecisions = [
		{ id: 'd1', title: 'Slack sign-in', day: 'Yesterday', status: 'approved', time: '16:20' },
		{ id: 'd2', title: 'Payment card', day: 'Thu 17 Dec', status: 'denied', time: '13:10' }
	];
	const hidden = render(VaultPage, {
		props: { paired: true, authorized: false, savedLogins, savedCards, recentDecisions }
	}).body;
	expect(hidden).not.toContain('Logins');
	expect(hidden).not.toContain('Company card');
	expect(hidden).not.toContain('Slack sign-in');

	const shownSaved = render(VaultPage, {
		props: { paired: true, authorized: true, savedLogins, savedCards, recentDecisions, initialTab: 'saved' }
	}).body;
	expect(shownSaved).toContain('Company card');
	expect(shownSaved).toContain('1881');
	expect(shownSaved).not.toContain('411111111111');
	expect(shownSaved).toContain('[redacted]');
	expect(shownSaved).not.toContain('topsecret');

	const shownHistory = render(VaultPage, {
		props: { paired: true, authorized: true, savedLogins, savedCards, recentDecisions, initialTab: 'history' }
	}).body;
	expect(shownHistory).toContain('Yesterday');
	expect(shownHistory).toContain('Slack sign-in');
	expect(shownHistory).toContain('Refused');
});

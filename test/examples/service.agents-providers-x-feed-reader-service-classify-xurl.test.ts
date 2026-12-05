import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyXUrl } from '../../src/services/agents-providers/x-feed-reader-service/classifyXUrl';

const unitId = 'service.agents-providers-x-feed-reader-service-classify-xurl';

test('Recognises the home and mentions feeds', () => {
	const home = classifyXUrl('https://x.com/home/');
	const mentions = classifyXUrl('https://twitter.com/notifications/mentions');

	expect(home).toBe('feed');
	expect(mentions).toBe('feed');
	recordExampleCases(
		{
			unitId,
			symbol: 'classifyXUrl',
			state: 'recognises-feed-pages',
			evidence: 'examples-cases',
			file: 'recognises-feed-pages.json'
		},
		[
			{
				name: 'home on x.com with a trailing slash is a feed',
				input: { address: 'https://x.com/home/' },
				output: home
			},
			{
				name: 'mentions on twitter.com is a feed',
				input: { address: 'https://twitter.com/notifications/mentions' },
				output: mentions
			}
		]
	);
});

test('Recognises account verification pages as a site check', () => {
	const access = classifyXUrl('https://x.com/account/access');
	const challenge = classifyXUrl('https://www.x.com/account/login_challenge');

	expect(access).toBe('site-check');
	expect(challenge).toBe('site-check');
	recordExampleCases(
		{
			unitId,
			symbol: 'classifyXUrl',
			state: 'recognises-site-check-pages',
			evidence: 'examples-cases',
			file: 'recognises-site-check-pages.json'
		},
		[
			{
				name: 'account access on x.com is a site check',
				input: { address: 'https://x.com/account/access' },
				output: access
			},
			{
				name: 'login challenge on www.x.com is a site check',
				input: { address: 'https://www.x.com/account/login_challenge' },
				output: challenge
			}
		]
	);
});

test('Treats any other X page as signed out', () => {
	const flow = classifyXUrl('https://x.com/i/flow/login');
	const root = classifyXUrl('https://x.com/');

	expect(flow).toBe('signed-out');
	expect(root).toBe('signed-out');
	recordExampleCases(
		{
			unitId,
			symbol: 'classifyXUrl',
			state: 'treats-other-x-pages-as-signed-out',
			evidence: 'examples-cases',
			file: 'treats-other-x-pages-as-signed-out.json'
		},
		[
			{
				name: 'login flow on x.com is signed out',
				input: { address: 'https://x.com/i/flow/login' },
				output: flow
			},
			{
				name: 'x.com root is signed out',
				input: { address: 'https://x.com/' },
				output: root
			}
		]
	);
});

test('Treats other hosts, plain http and unparseable addresses as elsewhere', () => {
	const otherHost = classifyXUrl('https://example.com/home');
	const plainHttp = classifyXUrl('http://x.com/home');
	const unparseable = classifyXUrl('not a url');

	expect(otherHost).toBe('elsewhere');
	expect(plainHttp).toBe('elsewhere');
	expect(unparseable).toBe('elsewhere');
	recordExampleCases(
		{
			unitId,
			symbol: 'classifyXUrl',
			state: 'treats-other-hosts-and-bad-addresses-as-elsewhere',
			evidence: 'examples-cases',
			file: 'treats-other-hosts-and-bad-addresses-as-elsewhere.json'
		},
		[
			{
				name: 'a host that is not X is elsewhere',
				input: { address: 'https://example.com/home' },
				output: otherHost
			},
			{
				name: 'plain http on x.com is elsewhere',
				input: { address: 'http://x.com/home' },
				output: plainHttp
			},
			{
				name: 'an address that does not parse is elsewhere',
				input: { address: 'not a url' },
				output: unparseable
			}
		]
	);
});

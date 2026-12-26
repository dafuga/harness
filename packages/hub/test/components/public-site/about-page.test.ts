import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AboutPage from '../../../src/components/public-site/AboutPage.svelte';
import { homeDownloadConfig } from '../../../src/configs/public-site/homeDownloadConfig';

type Props = Partial<Parameters<typeof render<typeof AboutPage>>[1]['props']>;
const html = (props: Props = {}) => render(AboutPage, { props: { enter: '/', ...props } }).body;

test('an unpublished Mac build is named as coming, never a dead link', () => {
	const body = html();
	expect(body).toContain('Mac app coming soon');
	expect(body).not.toContain('Download for Mac');
	expect(body).not.toMatch(/<a[^>]*download/);
	expect(body).toContain('iPhone app: coming soon.');
});

test('a published build is a direct download link and the way in keeps its name', () => {
	const body = html({ download: '/downloads/Harness.zip', entry: 'Your projects', enter: '/p' });
	expect(body).toMatch(/<a[^>]*href="\/downloads\/Harness\.zip"[^>]*download/);
	expect(body).toMatch(/<a[^>]*href="\/p"[^>]*>Your projects<\/a>/);
});

test('while checking or unavailable the page says so and offers no links', () => {
	expect(html({ state: 'loading' })).toContain('Loading…');
	const failed = html({ state: 'unavailable', retry: () => {} });
	expect(failed).toContain('This page could not load');
	expect(failed).toContain('Try again');
	expect(failed).not.toContain('<a ');
});

test('the Mac archive is asked for at its Hub path and the iPhone app stays pending', () => {
	expect(homeDownloadConfig).toEqual({
		mac: { path: '/downloads/Harness-mac-arm64.zip', mediaType: 'application/zip' },
		ios: null
	});
});

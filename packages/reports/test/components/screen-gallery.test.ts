import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ScreenGallery from '../../src/components/projects-sessions/hub-home/ScreenGallery.svelte';

test('ScreenGallery renders nothing when pictures is empty', () => {
	const html = render(ScreenGallery, { props: { pictures: [] } }).body;
	expect(html).not.toContain('data-part="ScreenGallery"');
	expect(html).not.toContain('data-part="ImageCard"');
	expect(html).not.toContain('<img');
});

test('ScreenGallery renders a single valid HTTPS screenshot through ImageCard', () => {
	const html = render(ScreenGallery, {
		props: {
			pictures: [{ url: 'https://example.com/desktop.png', label: 'Desktop view' }]
		}
	}).body;
	expect(html).toContain('data-part="ScreenGallery"');
	expect(html).toContain('data-harness-component="screen-gallery"');
	expect(html).toContain('data-field="pictures"');
	expect(html).toContain('data-part="ImageCard"');
	expect(html).toContain('data-state="ready"');
	expect(html).toContain('data-layout="single"');
	expect(html).toContain('Screenshots');
	expect(html).toContain('alt="Screenshot of Desktop view"');
	expect(html).toContain('aria-label="Open image: Desktop view"');
	expect(html).toContain('referrerpolicy="no-referrer"');
	expect(html.match(/<img/g)).toHaveLength(1);
});

test('ScreenGallery renders multiple valid screenshots in grid layout and deduplicates canonical URLs', () => {
	const html = render(ScreenGallery, {
		props: {
			pictures: [
				{ url: 'https://example.com/one.png', label: 'First screen' },
				{ url: 'https://EXAMPLE.COM/one.png', label: 'Duplicate host' },
				{ url: 'https://example.com/two.png', label: 'Second screen' }
			]
		}
	}).body;
	expect(html).toContain('data-part="ImageCard"');
	expect(html).toContain('data-layout="grid"');
	expect(html).toContain('First screen');
	expect(html).toContain('Second screen');
	expect(html).not.toContain('Duplicate host');
	expect(html.match(/<img/g)).toHaveLength(2);
});

test('ScreenGallery enforces trackerArtifactUrlSchema over ImageCard URL acceptance', () => {
	const html = render(ScreenGallery, {
		props: {
			pictures: [
				{ url: 'http://example.com/insecure.png', label: 'Insecure' },
				{ url: 'https://user:pass@example.com/creds.png', label: 'Creds' },
				{ url: 'javascript:alert(1)', label: 'Script' },
				{ url: '/relative/path.png', label: 'Relative' },
				{ url: 'data:image/png;base64,iVBORw0KGgo=', label: 'DataURI' },
				{ url: 'https://example.com/ok.png', label: 'Allowed' }
			]
		}
	}).body;
	expect(html).toContain('data-state="ready"');
	expect(html).toContain('data-layout="single"');
	expect(html).toContain('Allowed');
	expect(html).not.toContain('Insecure');
	expect(html).not.toContain('Creds');
	expect(html).not.toContain('Script');
	expect(html).not.toContain('Relative');
	expect(html).not.toContain('DataURI');
	expect(html.match(/<img/g)).toHaveLength(1);
});

test('ScreenGallery renders unavailable state when all provided screenshots fail validation', () => {
	const html = render(ScreenGallery, {
		props: {
			pictures: [
				{ url: 'http://example.com/a.png', label: 'Bad HTTP' },
				{ url: 'javascript:alert(1)', label: 'Bad JS' }
			]
		}
	}).body;
	expect(html).toContain('data-part="ScreenGallery"');
	expect(html).toContain('data-part="ImageCard"');
	expect(html).toContain('data-state="unavailable"');
	expect(html).toContain('Screenshots unavailable.');
	expect(html).not.toContain('<img');
});

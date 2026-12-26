import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import PartCard from '../../src/components/projects-sessions/hub-home/PartCard.svelte';
import PartDetailSheet from '../../src/components/projects-sessions/hub-home/PartDetailSheet.svelte';
import ImageCard from '../../src/components/projects-sessions/hub-home/ImageCard.svelte';
import ScreenGallery from '../../src/components/projects-sessions/hub-home/ScreenGallery.svelte';
import PrototypePage from '../../src/components/projects-sessions/hub-home/PrototypePage.svelte';
import type { ProjectPart } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory.types';

const base: ProjectPart = {
	id: 'hub.home',
	title: 'Home',
	category: 'Pages',
	status: 'Live',
	summary: ''
};
const revised: ProjectPart = { ...base, branch: 'main', commit: 'a'.repeat(40), version: 'v001' };

test('PartCard shows the quiet revision line only when revision pieces are known', () => {
	const withRevision = render(PartCard, { props: { part: revised, onOpen: () => {} } }).body;
	expect(withRevision).toContain('main · aaaaaaa · v001');
	const without = render(PartCard, { props: { part: base, onOpen: () => {} } }).body;
	expect(without).not.toContain('aaaaaaa');
	expect(without).not.toContain('v001');
});

test('PartDetailSheet shows the revision line and a History section', () => {
	const html = render(PartDetailSheet, { props: { part: revised, onClose: () => {} } }).body;
	expect(html).toContain('data-part="PartDetailSheet"');
	expect(html).toContain('main · aaaaaaa · v001');
	expect(html).toContain('History');
	expect(html).toContain('Current');
});

test('PartDetailSheet without a known revision says no change is recorded, in muted text', () => {
	const html = render(PartDetailSheet, { props: { part: base, onClose: () => {} } }).body;
	expect(html).toContain('History');
	expect(html).toContain('No recorded change');
	expect(html).not.toContain('aaaaaaa');
});

test('ImageCard hides label lines when labels are off but keeps accessible names', () => {
	const props = {
		images: [{ src: 'https://example.com/a.png', alt: 'Shot A', label: 'Alpha label' }]
	};
	const shown = render(ImageCard, { props }).body;
	expect(shown).toContain('Alpha label');
	const hidden = render(ImageCard, { props: { ...props, showLabels: false } }).body;
	expect(hidden).toContain('aria-label="Open image: Alpha label"');
	expect(hidden).not.toContain('ic-label');
});

test('ScreenGallery offers a Labels toggle beside the cards', () => {
	const html = render(ScreenGallery, {
		props: {
			pictures: [
				{ url: 'https://example.com/one.png', label: 'First screen' },
				{ url: 'https://example.com/two.png', label: 'Second screen' }
			]
		}
	}).body;
	expect(html).toContain('Labels');
	expect(html).toContain('aria-pressed="true"');
});

test('the prototype header names the Hub page instead of the raw part and revision', () => {
	const selection = {
		part: 'hub.home',
		projectId: '00000000-1111-4111-8111-000000000000',
		commit: 'a'.repeat(40),
		branch: 'main',
		version: 'v001'
	};
	const html = render(PrototypePage, {
		props: { selection, read: vi.fn(), close: vi.fn() }
	}).body;
	expect(html).toContain('Every Hub page from one set of parts');
	expect(html).toContain('aria-label="Page: Home. Show all pages"');
	expect(html).not.toContain('main · aaaaaaa · v001');
});

import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ExplorerCaptureGallery from '../../src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';
import {
	buildExplorerGallery,
	deviceOfViewport,
	groupGalleryByState,
	moveGallerySelection
} from '../../src/components/explorer-ui/explorer-gallery/explorerCaptureGallery';
import type { ExplorerProofCapture } from '../../src/components/explorer-ui/explorer-gallery/explorerCaptureGallery.types';

const states = [
	{ id: 'default', title: 'Default' },
	{ id: 'open', title: 'Open' }
];
const capture = (over: Partial<ExplorerProofCapture>): ExplorerProofCapture => ({
	state: 'default',
	viewport: 'desktop',
	build: 'abc1234',
	capturedAt: '2026-12-13T10:00:00.000Z',
	url: '/api/projects/p1/proof/artifact?sha256=deadbeef',
	...over
});

test('shown slots carry the exact build caption; every other state and device slot is explicit missing', () => {
	const items = buildExplorerGallery({ states, captures: [capture({})] });
	expect(items).toHaveLength(6);
	const shown = items.filter((item) => !item.missing);
	expect(shown).toHaveLength(1);
	expect(shown[0]).toMatchObject({
		state: 'default',
		device: 'desktop',
		build: 'abc1234',
		capturedAt: '2026-12-13T10:00:00.000Z'
	});
	expect(shown[0].caption).toBe('Captured from build abc1234 at time Dec 13, 10:00');
	const missing = items.filter((item) => item.missing);
	expect(missing.every((item) => item.url === undefined && item.caption === undefined)).toBe(true);
	expect(missing[0].note).toContain('No TestFactory capture recorded');
});

test('no captures means no images at all, never a design mock', () => {
	const items = buildExplorerGallery({ states, captures: [] });
	expect(items).toHaveLength(6);
	expect(items.every((item) => item.missing && item.url === undefined)).toBe(true);
	expect(buildExplorerGallery({ states: [], captures: [capture({})] })).toEqual([]);
});

test('a capture without image, build or time stays missing instead of being invented', () => {
	for (const over of [{ url: '' }, { build: '' }, { capturedAt: '' }] as Partial<ExplorerProofCapture>[]) {
		const items = buildExplorerGallery({ states, captures: [capture(over)] });
		expect(items.find((i) => i.state === 'default' && i.device === 'desktop')?.missing).toBe(true);
	}
});

test('the latest capture wins per state and device; mobile viewports land on the phone slot', () => {
	const items = buildExplorerGallery({
		states,
		captures: [
			capture({ viewport: 'mobile', capturedAt: '2026-12-12T10:00:00.000Z', build: 'old0000' }),
			capture({ viewport: 'phone', capturedAt: '2026-12-13T10:00:00.000Z', build: 'new1111' }),
			capture({ state: 'unknown-state' }),
			capture({ viewport: 'watch' })
		]
	});
	const phone = items.find((i) => i.state === 'default' && i.device === 'phone');
	expect(phone?.missing).toBe(false);
	expect(phone?.build).toBe('new1111');
	expect(items.every((i) => i.state !== 'unknown-state')).toBe(true);
	expect(deviceOfViewport('mobile')).toBe('phone');
	expect(deviceOfViewport('tablet')).toBe('tablet');
	expect(deviceOfViewport('desktop')).toBe('desktop');
	expect(deviceOfViewport('390')).toBe('phone');
	expect(deviceOfViewport('1280')).toBe('desktop');
	expect(deviceOfViewport('watch')).toBeNull();
});

test('keyboard navigation moves between shown captures only and wraps', () => {
	const items = buildExplorerGallery({
		states,
		captures: [capture({}), capture({ state: 'open', viewport: 'tablet' })]
	});
	const first = items.find((i) => !i.missing);
	expect(first).toBeDefined();
	const next = moveGallerySelection(items, first!.id, 1);
	expect(next).toBe('open|tablet');
	expect(moveGallerySelection(items, 'open|tablet', 1)).toBe(first!.id);
	expect(moveGallerySelection(items, first!.id, -1)).toBe('open|tablet');
	expect(moveGallerySelection(items.filter((i) => i.missing), 'default|desktop', 1)).toBeNull();
});

test('rendered gallery shows catalog counts verbatim, real images with captions, and explicit missing slots', () => {
	const items = buildExplorerGallery({ states, captures: [capture({})] });
	const body = render(ExplorerCaptureGallery, {
		props: { title: 'Checkout page', counts: { pages: 12, components: 34, factories: 5 }, items }
	}).body;
	expect(body).toContain('Checkout page');
	expect(body).toContain('12 pages');
	expect(body).toContain('34 components');
	expect(body).toContain('5 factories');
	expect(body).toContain('Captured from build abc1234 at time Dec 13, 10:00');
	expect(body).not.toContain('2026-12-13T10:00:00.000Z');
	expect(body).toContain('No TestFactory capture recorded');
	expect(body.match(/<img/g)).toHaveLength(1);
	expect(body).toContain('aria-pressed');
	expect(body).not.toContain('Previous capture');
});

test('rendered gallery without counts or captures invents no numbers and no images', () => {
	const items = buildExplorerGallery({ states, captures: [] });
	const body = render(ExplorerCaptureGallery, { props: { items } }).body;
	expect(body).not.toMatch(/\d+ pages/);
	expect(body.match(/<img/g)).toBeNull();
	expect(body).toContain('No TestFactory capture recorded');
});

test('groupGalleryByState preserves declared states with desktop, tablet and phone slots', () => {
	const items = buildExplorerGallery({ states, captures: [capture({})] });
	const groups = groupGalleryByState(items);
	expect(groups.map((g) => g.state)).toEqual(['default', 'open']);
	expect(groups[0].items.map((i) => i.device)).toEqual(['desktop', 'tablet', 'phone']);
	expect(groups[1].items.map((i) => i.device)).toEqual(['desktop', 'tablet', 'phone']);
});

test('selected capture opens the accessible lightbox with navigation, build ID and timestamp', () => {
	const items = buildExplorerGallery({
		states,
		captures: [
			capture({}),
			capture({
				state: 'open',
				viewport: 'tablet',
				build: 'def5678',
				capturedAt: '2026-12-13T11:30:00.000Z'
			})
		]
	});
	const body = render(ExplorerCaptureGallery, {
		props: { title: 'Button component', items, selectedId: 'default|desktop' }
	}).body;
	expect(body).toContain('Default · desktop');
	expect(body).toContain('Previous capture');
	expect(body).toContain('Next capture');
	expect(body).toContain('1 of 2');
	expect(body).toContain('aria-pressed="true"');
	expect(body).toContain('abc1234');
	expect(body).toContain('2026-12-13T10:00:00.000Z');
});

test('selecting a missing slot never opens the lightbox', () => {
	const items = buildExplorerGallery({ states, captures: [capture({})] });
	const body = render(ExplorerCaptureGallery, {
		props: { items, selectedId: 'open|desktop' }
	}).body;
	expect(body).not.toContain('Previous capture');
	expect(body).not.toContain('aria-pressed="true"');
});

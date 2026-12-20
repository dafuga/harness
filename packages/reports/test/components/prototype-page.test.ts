import { render } from 'svelte/server';
import PrototypePage from '../../src/components/projects-sessions/hub-home/PrototypePage.svelte';
import PrototypeCanvas from '../../src/components/projects-sessions/hub-home/PrototypeCanvas.svelte';

import { test, expect, vi } from 'vitest';
import { readPrototype } from '../../src/lib/projects-sessions/hub-home/prototypeReview';
import { nativePrototypeReview } from '../../src/lib/projects-sessions/hub-home/nativePrototypeReview';
import type { DesktopBridge } from '../../../desktop/src/models/development-tooling/DesktopBridge.types';
const selection = {
	part: 'hub.home',
	projectId: '00000000-1111-4111-8111-000000000000',
	commit: 'a'.repeat(40),
	branch: 'main',
	version: 'v001'
};
const preview = {
	...selection,
	design: { version: 'v001', images: [] },
	current: true,
	canComment: true,
	threads: [],
	consumers: ['hub.tasks'],
	preview: 'b'.repeat(64)
};
function client(value: unknown = preview) {
	return {
		preview: vi.fn(async () => Response.json(value)),
		submit: vi.fn(async () => Response.json({}))
	};
}
test('a different project, part or revision never supplies review data', async () => {
	for (const patch of [
		{ part: 'hub.tasks' },
		{ commit: 'c'.repeat(40) },
		{ branch: 'other' },
		{ projectId: crypto.randomUUID() },
		{ version: 'v002' }
	]) {
		await expect(readPrototype(selection, client({ ...preview, ...patch }))).rejects.toThrow();
	}
});
test('stale design is read only and an empty write response is not a receipt', async () => {
	expect(
		(await readPrototype(selection, client({ ...preview, current: false }))).comment
	).toBeUndefined();
	const api = client();
	const view = await readPrototype(selection, api);
	await expect(view.comment?.('Edit', crypto.randomUUID())).rejects.toThrow();
	expect(api.submit).toHaveBeenCalledTimes(1);
});
test('confirmed comment stays pinned to the preview', async () => {
	const api = client();
	const requestId = crypto.randomUUID();
	api.submit.mockImplementation(async () =>
		Response.json({
			collaborationCommit: 'c'.repeat(40),
			requestId,
			thread: { id: 't', messages: [{ text: 'Edit' }] }
		})
	);
	const view = await readPrototype(selection, api);
	await expect(view.comment?.('Edit', crypto.randomUUID())).rejects.toThrow();
	await expect(view.comment?.('Edit', requestId)).resolves.toBe('shared');
	expect(api.submit).toHaveBeenCalledWith(
		selection.part,
		expect.objectContaining({ requestId, preview: preview.preview, version: 'v001', text: 'Edit' })
	);
});
test('native pending comments remain pending and changing workspace stops writes', async () => {
	let current = true;
	const addComment = vi.fn(async () => ({ projectId: selection.projectId, kind: 'pending' }));
	const bridge = {
		addComment,
		entity: async () => ({
			id: selection.part,
			versions: [preview.design],
			latestVersion: 'v001',
			threads: []
		})
	} as unknown as DesktopBridge;
	const view = await nativePrototypeReview(bridge, () => current)(selection);
	await expect(view.comment?.('Edit', crypto.randomUUID())).resolves.toBe('pending');
	current = false;
	await expect(view.comment?.('Edit', crypto.randomUUID())).rejects.toThrow('Project changed');
	expect(addComment).toHaveBeenCalledTimes(1);
});

const screen = vi.hoisted(() => ({ phone: false }));
vi.mock('svelte/reactivity', async (original) => ({
	...(await original<Record<string, unknown>>()),
	MediaQuery: class {
		current = screen.phone;
	}
}));

function canvas(phone: boolean, ...viewports: string[]) {
	screen.phone = phone;
	const images = viewports.map((viewport) => ({
		state: '2026-12-18-built',
		viewport,
		sha256: 'b'.repeat(64),
		bytes: 100
	}));
	const review = { images, messages: [], consumers: [], image: vi.fn() };
	return render(PrototypeCanvas, { props: { review, title: selection.part } }).body;
}

test('phone prefers its published image while desktop keeps the first image', () => {
	for (const phone of [true, false]) {
		const html = canvas(phone, 'desktop', 'phone');
		const pressed = html.match(/<button[^>]*aria-pressed="true"[^>]*>([^<]+)/)?.[1];
		expect(pressed).toBe('2026-12-18-built · ' + (phone ? 'phone' : 'desktop'));
	}
});

test('missing phone keeps the published selection and empty stays empty', () => {
	expect(canvas(true, 'desktop', 'tablet')).toMatch(
		/aria-pressed="true"[^>]*>2026-12-18-built · desktop/
	);
	expect(canvas(true, 'desktop')).toContain('Loading image');
	expect(canvas(true)).toContain('No design images published.');
});

test('a refreshed review honors the chosen image only while it is still published', () => {
	screen.phone = true;
	const chosen = { state: 'Home', viewport: 'desktop', sha256: 'c'.repeat(64), bytes: 100 };
	const phone = { ...chosen, viewport: 'phone' };
	for (const available of [true, false]) {
		const images = [phone, { ...chosen, sha256: available ? chosen.sha256 : 'd'.repeat(64) }];
		const review = { images, messages: [], consumers: [], image: vi.fn() };
		const html = render(PrototypeCanvas, { props: { review, chosen, title: 'Home' } }).body;
		const pressed = html.match(/<button[^>]*aria-pressed="true"[^>]*>([^<]+)/)?.[1];
		expect(pressed).toBe(available ? 'Home · desktop' : 'Home · phone');
	}
});

test('the header identifies a shared build once and distinct states stay visible', () => {
	const version = 'Build 18ea41941408';
	const images = ['desktop', 'phone', 'tablet'].map((viewport) => ({
		state: version,
		viewport,
		sha256: 'c'.repeat(64),
		bytes: 100
	}));
	const review = { images, messages: [], consumers: [], image: vi.fn() };
	const labels = () => {
		const props = { review, title: 'Home', version };
		const html = render(PrototypeCanvas, { props }).body;
		return Array.from(html.matchAll(/<button[^>]*aria-pressed[^>]*>([^<]+)/g), (m) => m[1]);
	};
	expect(labels()).toEqual(['desktop', 'phone', 'tablet']);
	images[2].state = 'After';
	expect(labels()).toEqual([version + ' · desktop', version + ' · phone', 'After · tablet']);
});

test('the loading viewer has a single Back action and keeps the part and version visible', () => {
	const props = { selection, read: vi.fn(), close: vi.fn() };
	const html = render(PrototypePage, { props }).body;
	expect(html).toContain('Loading design…');
	expect(html).toContain(selection.part);
	expect(html).toContain(selection.version);
	expect(html.match(/<button\b[^>]*>/g)).toEqual([expect.stringContaining('aria-label="Back"')]);
});

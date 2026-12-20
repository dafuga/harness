import { test, expect, vi } from 'vitest';
import { render } from 'svelte/server';
import { PrototypesFactory } from '../../src/lib/projects-sessions/hub-home/PrototypesFactory';
import { readPrototype } from '../../src/lib/projects-sessions/hub-home/prototypeReview';
import { nativePrototypeReview } from '../../src/lib/projects-sessions/hub-home/nativePrototypeReview';
import PrototypeCanvas from '../../src/components/projects-sessions/hub-home/PrototypeCanvas.svelte';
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

async function sha256Hex(text: string): Promise<string> {
	const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

test('PrototypesFactory lists, reads, verifies integrity, and comments over web', async () => {
	const html = '<!DOCTYPE html><html><head><title>Élan</title></head><body>Hi</body></html>';
	const revision = await sha256Hex(html);
	const requestId = crypto.randomUUID();
	const msg = { id: 'm1', threadId: 't1', revision, text: 'Spacing', at: '2026-12-20T10:00:00Z' };
	const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		if (init?.method === 'POST') return Response.json({ ok: true });
		if (String(input).includes('?project=elan'))
			return Response.json({ project: 'elan', name: 'Élan', revision, html, messages: [msg] });
		return Response.json({ projects: [{ project: 'elan', name: 'Élan', revision }] });
	});
	const factory = new PrototypesFactory(fetchMock as unknown as typeof fetch);
	expect(await factory.listImports()).toEqual([{ project: 'elan', name: 'Élan', revision }]);
	const review = await factory.readImport('elan');
	expect(review.html).toBe(html);
	expect(review.images).toEqual([]);
	expect(review.messages[0]).toMatchObject({
		id: 'm1',
		threadId: 't1',
		text: 'Spacing',
		at: msg.at
	});
	expect(await review.comment?.(' Tighten header ', requestId, 't1')).toBe('shared');
	expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/prototypes/imports', {
		cache: 'no-store',
		redirect: 'error',
		credentials: 'same-origin'
	});
	const body = JSON.stringify({
		action: 'comment',
		project: 'elan',
		revision,
		text: 'Tighten header',
		requestId,
		threadId: 't1'
	});
	expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/prototypes/imports', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body,
		credentials: 'same-origin',
		redirect: 'error'
	});
});

test('PrototypesFactory rejects tampered HTML, wrong project, oversized HTML, and bad slugs', async () => {
	const html = '<!doctype html><html><body>ok</body></html>';
	const revision = await sha256Hex(html);
	const factory = new PrototypesFactory();
	const detail = (patch: Record<string, unknown>) => async () => ({
		project: 'elan',
		name: 'Élan',
		revision,
		html,
		messages: [],
		...patch
	});
	await expect(factory.listImports(async () => ({ projects: [] }))).resolves.toEqual([]);
	await expect(factory.readImport('Bad Slug', detail({}))).rejects.toThrow();
	await expect(factory.readImport('elan', detail({ project: 'other' }))).rejects.toThrow(
		'project mismatch'
	);
	await expect(factory.readImport('elan', detail({ revision: '0'.repeat(64) }))).rejects.toThrow(
		'revision mismatch'
	);
	const big = 'a'.repeat(1_048_577);
	const bigPatch = { html: big, revision: await sha256Hex(big) };
	await expect(factory.readImport('elan', detail(bigPatch))).rejects.toThrow('size limit');
	const note = { project: 'elan', revision, text: 'note', requestId: crypto.randomUUID() };
	await expect(factory.commentImport(note, async () => ({ ok: false }))).rejects.toThrow();
});

test('PrototypeCanvas sandboxes interactive HTML with allow-scripts, no-referrer, and strict CSP after doctype', () => {
	const review = { images: [], messages: [], consumers: [], image: async () => '' };
	for (const html of [
		'<!DOCTYPE html><html><head></head><body><script>1</script></body></html>',
		'\uFEFF<!doctype html><html><body>hi</body></html>',
		'<html><body>no doctype</body></html>'
	]) {
		const rendered = render(PrototypeCanvas, {
			props: { title: 'Élan', review: { ...review, html } }
		}).body;
		expect(rendered).toContain('sandbox="allow-scripts"');
		expect(rendered).not.toContain('allow-same-origin');
		expect(rendered).not.toContain('allow-forms');
		expect(rendered).toContain('referrerpolicy="no-referrer"');
		expect(rendered).toMatch(
			/srcdoc="&lt;!doctype html>&lt;meta http-equiv=&quot;Content-Security-Policy&quot;/i
		);
		for (const directive of [
			"default-src 'none'",
			"script-src 'unsafe-inline'",
			"style-src 'unsafe-inline'",
			'img-src data: blob:',
			'font-src data: blob:',
			'media-src data: blob:',
			"connect-src 'none'"
		])
			expect(rendered).toContain(directive);
	}
	const imageOnly = render(PrototypeCanvas, { props: { title: 'Image', review } }).body;
	expect(imageOnly).not.toContain('<iframe');
	expect(imageOnly).toContain('No design images published.');
});

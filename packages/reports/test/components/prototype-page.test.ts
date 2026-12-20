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
		submit: vi.fn(async (_part: string, _change: unknown) => Response.json({}))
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

test('published regions stay on the preview, receipt and thread through a reply', async () => {
	const image = { sha256: 'd'.repeat(64), state: 'Home', viewport: 'mobile', bytes: 100 };
	const target = {
		imageSha256: image.sha256,
		state: image.state,
		viewport: image.viewport,
		region: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 }
	};
	const design = { ...preview.design, images: [image] };
	const requestId = crypto.randomUUID();
	const thread = { id: crypto.randomUUID(), target, messages: [{ id: 'm', text: 'Edit' }] };
	const api = client({ ...preview, design, threads: [thread] });
	const receipt = { collaborationCommit: 'e'.repeat(40), requestId, thread };
	api.submit.mockImplementation(async () => Response.json(receipt));
	const view = await readPrototype(selection, api);
	expect(view.messages[0].target).toEqual(target);
	expect(view.consumers).toEqual(preview.consumers);
	for (const patch of [
		{ imageSha256: 'f'.repeat(64) },
		{ state: 'Other' },
		{ viewport: 'desktop' },
		{ region: { ...target.region, x: 0.9 } }
	]) {
		await expect(
			view.comment?.('Edit', requestId, undefined, { ...target, ...patch })
		).rejects.toThrow();
	}
	expect(api.submit).not.toHaveBeenCalled();
	await expect(view.comment?.('Edit', requestId, undefined, target)).resolves.toBe('shared');
	expect(api.submit).toHaveBeenCalledWith(
		selection.part,
		expect.objectContaining({
			target,
			preview: preview.preview,
			commit: selection.commit,
			version: selection.version
		})
	);
	await expect(view.comment?.('Edit', requestId, thread.id)).resolves.toBe('shared');
	expect(api.submit).toHaveBeenLastCalledWith(
		selection.part,
		expect.objectContaining({ threadId: thread.id })
	);
	expect(api.submit.mock.calls.at(-1)?.[1]).not.toHaveProperty('target');
	api.submit.mockImplementation(async () =>
		Response.json({ ...receipt, thread: { ...thread, target: null } })
	);
	await expect(view.comment?.('Edit', requestId, undefined, target)).rejects.toThrow();
	await expect(view.comment?.('Edit', requestId, thread.id)).rejects.toThrow();
});

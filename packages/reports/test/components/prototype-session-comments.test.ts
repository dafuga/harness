import { expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import CommentList from '../../src/components/projects-sessions/hub-home/CommentList.svelte';
import { PrototypePageReview } from '../../src/components/projects-sessions/hub-home/prototypePageReview.svelte';
import { PrototypesFactory } from '../../src/lib/projects-sessions/hub-home/PrototypesFactory';
import type {
	CompareCommentTarget,
	Review
} from '../../src/lib/projects-sessions/hub-home/prototypeReview.types';

const HTML = '<!doctype html><html><body>Élan</body></html>';
const REV_B = `p:elan:${'b'.repeat(64)}`;

async function sha256(text: string): Promise<string> {
	const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function receiptBody(rev: string, reqId: string, body: string, part = 'Home') {
	const scope = { projectId: 'elan', partId: part, pageId: 'Home', versionId: rev, revision: rev };
	const comment = {
		id: reqId,
		...scope,
		authorId: 'owner-1',
		body,
		status: 'waiting',
		visible: true,
		createdAt: '2026-12-20T17:00:00Z'
	};
	const intent = { id: `task-intent:elan:${reqId}`, commentId: reqId, ...scope };
	const bundle = {
		idempotencyKey: reqId,
		projectId: 'elan',
		revision: rev,
		commentIds: [reqId],
		replayed: false,
		typedIntentOnly: true,
		liveCall: false,
		taskIntents: [intent]
	};
	const receipt = {
		receiptId: 'rcpt-1',
		taskId: 'task-abc123',
		idempotencyKey: reqId,
		projectId: 'elan',
		commentId: reqId,
		revision: rev,
		state: 'queued',
		replayed: false,
		recordedAt: '2026-12-20T17:00:01Z',
		compareVersion: REV_B
	};
	return { comment, bundle, receipt };
}

test('dispatches compare comments with verified receipt and preserves private imports', async () => {
	const revision = await sha256(HTML);
	const reqId = crypto.randomUUID();
	const body = 'Compare · v1 vs v2\nTighten hero';
	const compare: CompareCommentTarget = { version: REV_B, page: 'Home', part: 'Élan' };
	const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		if (String(input).includes('/comments') && init?.method === 'POST') {
			return Response.json(receiptBody(revision, reqId, body, 'Élan'), { status: 202 });
		}
		if (init?.method === 'POST') return Response.json({ ok: true });
		return Response.json({ project: 'elan', name: 'Élan', revision, html: HTML, messages: [] });
	});
	const review = await new PrototypesFactory(fetchMock as unknown as typeof fetch).readImport(
		'elan',
		undefined,
		{ host: 'hub.example' }
	);
	await expect(review.sendToSession?.(body, reqId, compare)).resolves.toBe('shared');
	expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/projects/elan/comments', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			commentId: reqId,
			partId: 'Élan',
			pageId: 'Home',
			versionId: revision,
			body,
			expectedRevision: revision,
			host: 'hub.example',
			idempotencyKey: reqId,
			sendToSession: true,
			compareVersion: REV_B
		}),
		credentials: 'same-origin',
		redirect: 'error'
	});
	await expect(review.comment?.('Private note', crypto.randomUUID())).resolves.toBe('shared');
	expect(fetchMock).toHaveBeenNthCalledWith(
		3,
		'/api/prototypes/imports',
		expect.objectContaining({ method: 'POST' })
	);
});

test('rejects unverified or mismatched receipts and 503 without blind retry', async () => {
	const revision = await sha256(HTML);
	const reqId = crypto.randomUUID();
	const compare: CompareCommentTarget = { version: REV_B, page: 'Home' };
	const base = receiptBody(revision, reqId, 'Fix spacing');
	const native = async () => ({
		project: 'elan',
		name: 'Élan',
		revision,
		html: HTML,
		messages: []
	});
	const bad = [
		{ ...base, receipt: undefined },
		{ ...base, receipt: { ...base.receipt, state: 'refused' } },
		{ ...base, receipt: { ...base.receipt, state: 'unconfirmed' } },
		{ ...base, receipt: { ...base.receipt, commentId: 'other' } },
		{ ...base, receipt: { ...base.receipt, revision: '0'.repeat(64) } },
		{ ...base, receipt: { ...base.receipt, projectId: 'other' } },
		{ ...base, receipt: { ...base.receipt, compareVersion: `p:elan:${'c'.repeat(64)}` } }
	];
	for (const payload of bad) {
		const sessionFetcher = vi.fn(async () => Response.json(payload, { status: 202 }));
		const review = await new PrototypesFactory().readImport('elan', native, {
			sessionFetcher,
			host: 'hub.example'
		});
		await expect(review.sendToSession?.('Fix spacing', reqId, compare)).rejects.toThrow();
		expect(sessionFetcher).toHaveBeenCalledTimes(1);
	}
	const down = vi.fn(async () => Response.json({ error: 'TRACKER_UNAVAILABLE' }, { status: 503 }));
	const review = await new PrototypesFactory().readImport('elan', native, {
		sessionFetcher: down,
		host: 'hub.example'
	});
	await expect(review.sendToSession?.('Fix spacing', reqId, compare)).rejects.toThrow('503');
	expect(down).toHaveBeenCalledTimes(1);
});

test('native import fails closed without bridge, invalid host, long key, or stale revision', async () => {
	const revision = await sha256(HTML);
	const spy = vi.fn();
	const native = async () => ({
		project: 'elan',
		name: 'Élan',
		revision,
		html: HTML,
		messages: []
	});
	const factory = new PrototypesFactory(spy as unknown as typeof fetch);
	expect((await factory.readImport('elan', native)).sendToSession).toBeUndefined();
	const badHost = await factory.readImport('elan', native, {
		sessionFetcher: spy as unknown as typeof fetch,
		host: 'https://hub.example/path'
	});
	expect(badHost.sendToSession).toBeUndefined();
	const ok = await factory.readImport('elan', native, {
		sessionFetcher: spy as unknown as typeof fetch,
		host: 'hub.example'
	});
	await expect(
		ok.sendToSession?.('Note', crypto.randomUUID(), {
			version: `p:${'a'.repeat(14)}:${'b'.repeat(64)}`,
			page: 'Home'
		})
	).rejects.toThrow();
	const stale = await factory.readImportRevision(
		'elan',
		revision,
		async () => ({ ...(await native()), latestRevision: 'f'.repeat(64), latest: false }),
		{ sessionFetcher: spy as unknown as typeof fetch, host: 'hub.example' }
	);
	expect(stale.sendToSession).toBeUndefined();
	expect(stale.comment).toBeUndefined();
	expect(spy).not.toHaveBeenCalled();
});

test('PrototypePageReview sends to session only on compare and reuses key after unconfirmed error', async () => {
	const comment = vi.fn<NonNullable<Review['comment']>>();
	const sendToSession = vi.fn<NonNullable<Review['sendToSession']>>();
	const make = (withSession: boolean): Review => ({
		images: [],
		messages: [],
		consumers: [],
		image: async () => '',
		comment,
		...(withSession ? { sendToSession } : {})
	});
	const viewer = new PrototypePageReview(async () => make(true));
	await viewer.refresh();
	viewer.selectComparison('Compare · v1 vs v2', REV_B, 'Home', 'Élan');
	expect(viewer.sendToSession).toBe(true);
	viewer.draft = 'Make hero larger';
	sendToSession.mockRejectedValueOnce(new Error('503'));
	await viewer.send();
	const firstId = sendToSession.mock.calls[0][1];
	expect(viewer.draft).toBe('Make hero larger');
	expect(viewer.error).toBe(true);
	await viewer.refresh();
	sendToSession.mockResolvedValueOnce('shared');
	await viewer.send();
	expect(sendToSession.mock.calls[1][1]).toBe(firstId);
	expect(comment).not.toHaveBeenCalled();
	expect(viewer.activeCommentId).toBe(firstId);
	expect(viewer.notice).toBe('Sent to session.');
	viewer.selectComparison('Compare · whole page', REV_B, 'Home', 'Élan');
	expect(viewer.commentMode).toBe(true);
	viewer.replying = 't1';
	expect(viewer.sendToSession).toBe(false);
	const html = (flag: boolean) =>
		render(CommentList, {
			props: {
				review: make(flag),
				draft: 'x',
				sending: false,
				sendToSession: flag,
				send: async () => {}
			}
		}).body;
	expect(html(true)).toContain('Send to session');
	expect(html(false)).not.toContain('Send to session');
});

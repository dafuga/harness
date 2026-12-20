import { expect, test, vi } from 'vitest';
import { PrototypesFactory } from '../../src/lib/projects-sessions/hub-home/PrototypesFactory';

async function sha256Hex(text: string): Promise<string> {
	const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function historyFixture() {
	const v1 = '<!doctype html><html><body>v1</body></html>';
	const v2 = '<!doctype html><html><body>v2</body></html>';
	const [h1, h2] = [await sha256Hex(v1), await sha256Hex(v2)];
	const msg1 = {
		id: 'm1',
		threadId: 't1',
		revision: h1,
		text: 'Old note',
		at: '2026-12-20T09:00:00Z'
	};
	const historyBody = {
		project: 'elan',
		name: 'Élan',
		latestRevision: h2,
		revisions: [
			{
				revision: h2,
				name: 'Élan',
				importedAt: '2026-12-20T10:00:00Z',
				latest: true,
				commentCount: 0
			},
			{
				revision: h1,
				name: 'Élan',
				importedAt: '2026-12-20T09:00:00Z',
				latest: false,
				commentCount: 1
			}
		]
	};
	const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
		const url = String(input);
		if (url.includes('history=1')) return Response.json(historyBody);
		const isOld = url.includes(`revision=${h1}`);
		return Response.json({
			project: 'elan',
			name: 'Élan',
			revision: isOld ? h1 : h2,
			latestRevision: h2,
			latest: !isOld,
			html: isOld ? v1 : v2,
			messages: isOld ? [msg1] : []
		});
	});
	return { v1, h1, h2, historyBody, fetchMock };
}

test('lists revision history and reads immutable revisions read-only when not latest', async () => {
	const { v1, h1, h2, historyBody, fetchMock } = await historyFixture();
	const factory = new PrototypesFactory(fetchMock as unknown as typeof fetch);
	expect(await factory.listImportRevisions('elan')).toEqual(historyBody);
	const oldReview = await factory.readImportRevision('elan', h1);
	expect(oldReview).toMatchObject({ revision: h1, latestRevision: h2, latest: false, html: v1 });
	expect(oldReview.messages[0]).toMatchObject({ id: 'm1', revision: h1, text: 'Old note' });
	expect(oldReview.comment).toBeUndefined();
	const latestReview = await factory.readImportRevision('elan', h2);
	expect(latestReview.latest).toBe(true);
	expect(latestReview.comment).toBeTypeOf('function');
	const opts = { cache: 'no-store', redirect: 'error', credentials: 'same-origin' };
	expect(fetchMock).toHaveBeenNthCalledWith(
		1,
		'/api/prototypes/imports?project=elan&history=1',
		opts
	);
	expect(fetchMock).toHaveBeenNthCalledWith(
		2,
		`/api/prototypes/imports?project=elan&revision=${h1}`,
		opts
	);
});

test('rejects mismatched history project or unpinned comments on immutable revision reads', async () => {
	const v1 = '<!doctype html><html><body>v1</body></html>';
	const h1 = await sha256Hex(v1);
	const h2 = 'b'.repeat(64);
	const msg = {
		id: 'm1',
		threadId: 't1',
		revision: h2,
		text: 'Wrong rev',
		at: '2026-12-20T09:00:00Z'
	};
	const factory = new PrototypesFactory();
	await expect(
		factory.readImportRevision('elan', h1, async () => ({
			project: 'elan',
			name: 'Élan',
			revision: h1,
			latestRevision: h2,
			latest: false,
			html: v1,
			messages: [msg]
		}))
	).rejects.toThrow('comment revision mismatch');
	await expect(
		factory.listImportRevisions('elan', async () => ({
			project: 'other',
			name: 'Other',
			latestRevision: h1,
			revisions: []
		}))
	).rejects.toThrow('project mismatch');
});

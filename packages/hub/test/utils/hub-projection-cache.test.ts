import { expect, test, vi } from 'vitest';
import {
	actor,
	outsider,
	project,
	unit,
	commit,
	projectionFixture
} from '../support/projectionFixture';

test('hosted projection cache avoids rebuilding unchanged GitHub snapshots and still checks membership', async () => {
	const f = projectionFixture(),
		query = { branch: 'feat/a/b', commit: null };
	const first = await f.projection.snapshot(actor, project.id, query);
	f.source.changed = async () => {
		throw Error('Unexpected projection rebuild');
	};
	expect(await f.projection.snapshot(actor, project.id, query)).toEqual(first);
	await expect(f.projection.snapshot(outsider, project.id, query)).rejects.toThrow();
	f.source.optionalRef = async () => ({ commit: '8'.repeat(40), tree: '7'.repeat(40) });
	await expect(f.projection.snapshot(actor, project.id, query)).rejects.toThrow(
		'Unexpected projection rebuild'
	);
});

test('a failed branch refresh rejects, then rebuilds the new tip once and reuses it', async () => {
	const f = projectionFixture(),
		query = { branch: 'feat/a/b', commit: null },
		next = '8'.repeat(40);
	const snapshot = () => f.projection.snapshot(actor, project.id, query);
	const warm = await snapshot();
	expect(warm.revision.commit).toBe(commit);

	function moveBranch({ source }: typeof f) {
		source.branches = async () => [{ name: query.branch, tip: next }];
		source.resolve = async () => ({ commit: next, tree: '7'.repeat(40) });
		const commits = source.commits;
		source.commits = async (...args) => [
			{ hash: next, subject: 'feat: moved', authoredAt: '2026-10-13T00:00:00Z' },
			...(await commits(...args))
		];
	}

	moveBranch(f);
	const rebuilds = vi.spyOn(f.source, 'commits').mockRejectedValueOnce(Error('Transient failure'));
	await expect(snapshot()).rejects.toThrow('Transient failure');
	expect(rebuilds).toHaveBeenCalledTimes(1);

	const recovered = await snapshot();
	expect(rebuilds).toHaveBeenCalledTimes(2);
	expect(recovered.revision).toEqual({
		branch: query.branch,
		commit: next,
		tip: next,
		atTip: true
	});
	expect(recovered.cache?.identity.sourceCommit).toBe(next);
	const cold = projectionFixture();
	moveBranch(cold);
	expect(recovered).toEqual(await cold.projection.snapshot(actor, project.id, query));
	expect(await snapshot()).toEqual(recovered);
	expect(rebuilds).toHaveBeenCalledTimes(2);
});

test('cached entity metadata does not freeze comments at an older collaboration commit', async () => {
	const f = projectionFixture(),
		query = { entityId: unit.id, commit, branch: 'feat/a/b' };
	await f.projection.entity(actor, project.id, query);
	const anchor = {
		entityId: unit.id,
		branch: 'feat/a/b',
		commit,
		version: null,
		imageSha256: null,
		state: null,
		viewport: null,
		region: null
	};
	await f.api.addComment(actor, {
		projectId: project.id,
		requestId: crypto.randomUUID(),
		anchor,
		text: 'Review this page'
	});
	const shown = await f.projection.entity(actor, project.id, query);
	expect(shown.threadCount).toBe(1);
	const messages = await f.projection.messages(actor, project.id, {
		...query,
		threadId: shown.threads[0].id
	});
	expect(messages[0].text).toBe('Review this page');
});

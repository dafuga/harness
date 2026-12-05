import { test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { withTempRepo } from '../../support/temporary';
import {
	addReviewItem,
	completionReviewFixture,
	markReviewDone,
	reviewItem,
	reviewRequest,
	startReviewRun,
	tickUntil
} from '../../support/trackerCompletionReviewFixture';

vi.setConfig({ testTimeout: 40_000 });

test('rejecting a completed result charges its run, reopens the item and queues a retry', () =>
	withTempRepo(async (repo) => {
		const fixture = completionReviewFixture(repo);
		await startReviewRun(fixture);
		const early = await reviewRequest(fixture.runtime, reviewItem, 'reject');
		expect(early.status).toBe(409);
		await verifyLiveCompletion(fixture.runtime);
		const finishing = await reviewRequest(fixture.runtime, reviewItem, 'reject');
		expect(finishing.status).toBe(409);
		await tickUntil(fixture.tick, () => expect(fixture.runs()[0].outcome).toBe('done'));

		const reply = await reviewRequest(fixture.runtime, reviewItem.slice(0, 6), 'reject', {
			reason: 'wrong approach'
		});
		expect(reply.status).toBe(200);
		expect(await reply.json()).toMatchObject({ status: 'open', rejected_run: { id: 1 } });
		expect(fixture.runs()).toMatchObject([
			{ outcome: 'rejected', failure_reason: 'wrong approach' },
			{ attempt: 2, state: 'queued', escalated_from: 1 }
		]);
		expect(fixture.notes()).toContain('rejected: wrong approach');
	}));

test('rejecting without a local auto-run only reopens; another computer must reject its own', () =>
	withTempRepo(async (repo) => {
		const fixture = completionReviewFixture(repo);
		addReviewItem(fixture);
		markReviewDone(fixture);
		const reply = await reviewRequest(fixture.runtime, reviewItem, 'reject');
		expect(await reply.json()).toMatchObject({ status: 'open', rejected_run: null });
		expect(fixture.notes()).toContain('rejected: rejected by Daniel');

		markReviewDone(fixture);
		fixture.database
			.prepare(
				`INSERT INTO remote_runs(node,id,item_id,attempt,rung,cli,model,state,outcome,queued_at,ended_at)
				VALUES ('harbor-mbp-2',7,?,1,'sol','codex','gpt-6.2-sol','finished','done',1,2)`
			)
			.run(reviewItem);
		const remote = await reviewRequest(fixture.runtime, reviewItem, 'reject');
		expect(remote.status).toBe(409);
		expect((await remote.json()).error).toContain('harbor-mbp-2');
		expect(fixture.item().status).toBe('done');
	}));

test('an item finished by hand credits its failed auto-runs to a human redo', () =>
	withTempRepo(async (repo) => {
		const fixture = completionReviewFixture(repo);
		await startReviewRun(fixture);
		await tickUntil(fixture.tick, () => expect(fixture.runs()[1]?.outcome).toBe('failed'));
		expect(fixture.item().status).toBe('blocked');
		expect(fixture.runs().map((run) => run.redone_by)).toEqual([null, null]);
		markReviewDone(fixture);
		await tickUntil(fixture.tick, () =>
			expect(fixture.runs().map((run) => run.redone_by)).toEqual(['human', 'human'])
		);
	}));

async function verifyLiveCompletion(runtime: Parameters<typeof reviewRequest>[0]) {
	const post = (verb: string, body: Record<string, string>) =>
		reviewRequest(runtime, reviewItem, verb, body);
	const patch = (body: object) =>
		runtime.items.handle(
			new Request(`http://tracker-fixture.invalid/items/${reviewItem}`, {
				method: 'PATCH',
				body: JSON.stringify(body)
			})
		);
	await patch({ title: 'Add YouTube + verify Netflix live' });
	await post('note', {
		text: 'CoS: Single live proof for the combined build: YouTube + Netflix in a disposable profile.'
	});
	await post('note', {
		text: 'Live YouTube attempt: empty player captions; no overlay was observed.'
	});

	const before = runtime.store.maxSeq();
	const generic = await post('done', { note: 'Done per Daniel. Live proof = Daniel’s own use.' });
	expect(generic.status).toBe(409);
	expect((await generic.json()).error).toMatch(/Netflix.*YouTube|YouTube.*Netflix/);
	expect((await patch({ status: 'done' })).status).toBe(409);
	expect(runtime.store.maxSeq()).toBe(before);

	await post('note', { text: 'Live checks required: Prime Video' });
	await post('note', {
		text: 'Live proof: Prime Video | observed | fixture-mac | v0.3.0 | Daniel reported seeing the subtitle card on Prime Video | https://example.test/prime-proof'
	});
	const youtube =
		'Live proof: YouTube | observed | fixture-mac | v0.3.0 | Subtitle card appeared during playback | https://example.test/youtube-proof';
	await post('note', { text: youtube });
	await post('note', { text: 'Live proof: YouTube | not seen' });
	const partial = await post('done', {
		note: 'Live proof: Netflix | observed | fixture-mac | v0.3.0 | Playback reached the subtitle card | https://example.test/netflix-proof'
	});
	expect(partial.status).toBe(409);
	expect((await partial.json()).error).toContain('YouTube');
	await post('note', { text: youtube });
	expect(
		(
			await post('done', {
				note: 'Live proof: Netflix | observed | fixture-mac | v0.3.0 | Playback reached the subtitle card | https://example.test/netflix-proof'
			})
		).status
	).toBe(200);
}

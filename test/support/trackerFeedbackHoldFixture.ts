import { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import type { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';

type Items = TrackerNativeRuntimeService['items'];

function send(items: Items, path: string, body?: object, actor = 'fixture-actor') {
	return items.handle(
		new Request(`http://tracker.fixture${path}`, {
			method: body ? 'POST' : 'GET',
			headers: { 'x-tracker-as': actor },
			body: body && JSON.stringify(body)
		})
	);
}

async function readItem(items: Items, id: string) {
	return (await send(items, `/items/${id}`)).json();
}

async function retroChildren(items: Items, id: string) {
	return (await send(items, `/items?status=all&parent=${id}`)).json();
}

function stallJournal(store: TrackerPersistenceService, now: () => number) {
	let peerSeq = 0;
	return (itemId: string, identity: string, awaitingAnswer: boolean) => {
		const peerDb = new DatabaseSync(':memory:');
		try {
			const peer = new TrackerPersistenceService(peerDb, 'harbor-mbp-2', {
				now: () => now() + ++peerSeq * 60_000
			});
			const report = peer.appendLocal({
				itemId,
				fields: {
					session_stall: {
						kind: 'blocked',
						reason: 'run blocked',
						identity,
						...(awaitingAnswer && { awaitingAnswer: true })
					}
				}
			});
			expect(store.applyOps([report])).toBe(1);
		} finally {
			peerDb.close();
		}
	};
}

/**
 * Regression for q4d3s4: a prototype held for Daniel feedback has no public
 * blockedReason, so its blocked run must not file a stall retro - before the
 * Chief of Staff answer, after it, or when the hub reads the event late.
 */
export async function verifyFeedbackHoldStall(runtime: TrackerNativeRuntimeService) {
	const { store, now, items } = runtime;
	const journal = stallJournal(store, now);
	const create = async (title: string) =>
		(await (await send(items, '/items', { title })).json()).id as string;
	const verb = (id: string, name: string, body: object, actor: string) =>
		send(items, `/items/${id}/${name}`, body, actor);
	const noRetro = async (id: string) => expect(await retroChildren(items, id)).toEqual([]);

	const holdId = await create('Synthetic feedback hold');
	await verb(
		holdId,
		'block',
		{ reason: 'Waiting on Daniel for fixture comments' },
		'auto-worker-r1'
	);
	expect(await readItem(items, holdId)).toMatchObject({
		status: 'blocked',
		blocked_reason: null,
		review_status: 'awaiting Chief of Staff review'
	});
	journal(holdId, 'hold-run-legacy', false);
	await noRetro(holdId);
	journal(holdId, 'hold-run-1', true);
	await noRetro(holdId);

	const answer = await verb(
		holdId,
		'answer',
		{ answer: 'Sent to Daniel; wait for comments.' },
		'Chief of Staff'
	);
	expect(answer.status).toBe(200);
	expect(await readItem(items, holdId)).toMatchObject({ chief_answered: true });
	store.appendLocal({ itemId: holdId, fields: { status: 'blocked', blocked_reason: '' } });
	expect(await readItem(items, holdId)).toMatchObject({
		status: 'blocked',
		blocked_reason: '',
		chief_answered: true
	});
	journal(holdId, 'hold-run-2', true);
	await noRetro(holdId);
	journal(holdId, 'hold-run-legacy-2', false);
	await noRetro(holdId);

	const controlId = await create('Synthetic unexplained block');
	journal(controlId, 'control-run-1', false);
	const controlRetros = await retroChildren(items, controlId);
	expect(controlRetros).toHaveLength(1);
	expect(controlRetros[0].notes).toContain('run blocked');
}

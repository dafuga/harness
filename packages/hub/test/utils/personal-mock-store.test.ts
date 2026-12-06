import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	personalDraftId,
	personalMockClock
} from '../../src/lib/projects-sessions/personalMockFixtures';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { PersonalMockStoreError } from '../../src/lib/projects-sessions/personalMockStore.types';

const camille = personalDraftId(1);
const garage = personalDraftId(2);
const henri = personalDraftId(3);
/** The kind of store error a call throws, or undefined when it does not throw. */
function errorKind(run: () => unknown): string | undefined {
	try {
		run();
		return undefined;
	} catch (cause) {
		return cause instanceof PersonalMockStoreError ? cause.kind : 'unexpected';
	}
}

const tripwire = () => {
	throw new Error('a real adapter was constructed in mock mode');
};

function store() {
	return new PersonalMockStore({
		now: () => personalMockClock,
		onRealAdapterConstructed: tripwire
	});
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('PersonalMockStore fixtures', () => {
	test('seeds the two people, Family, Chores and the five work agents', () => {
		const names = store()
			.snapshot()
			.agents.map((agent) => agent.name);
		expect(names).toEqual(
			expect.arrayContaining([
				'Dad',
				'Uncle Henri',
				'Family',
				'Chores',
				'Chief of Staff',
				'Atlas',
				'Birch',
				'Cedar',
				'Delta'
			])
		);
	});

	test('puts Dad on the board after 3...Bf5 and seeds the Camille, Garage and failed-delivery items', () => {
		const snapshot = store().snapshot();
		expect(snapshot.chess?.fen.split(' ')[0]).toContain('ppp1pppp/5n2/3p1b2');
		expect(snapshot.chess?.lastMove).toEqual({ from: 'c8', to: 'f5', san: '3...Bf5' });
		const titles = snapshot.replyTasks.map((task) => task.title).join('\n');
		expect(titles).toContain('Camille');
		expect(titles).toContain('Garage Lemaire');
		const failed = snapshot.drafts.find((draft) => draft.status === 'failed');
		expect(failed?.failureReason).toBe('Not sent: your Mac was offline. Nothing was delivered.');
	});

	test('returns deterministic output across fresh stores', () => {
		expect(store().snapshot()).toEqual(store().snapshot());
	});
});

describe('PersonalMockStore drafts', () => {
	test('editing increments the revision and keeps originalBody for Undo', () => {
		const s = store();
		const before = s.listDrafts().find((draft) => draft.id === camille);
		const edited = s.editDraft(camille, 1, 'Changed text');
		expect(edited.revision).toBe(2);
		expect(edited.editedByUser).toBe(true);
		expect(edited.originalBody).toBe(before?.originalBody);
		expect(edited.history.at(-1)?.kind).toBe('edited');
	});

	test('sending produces one fake receipt, closes the reply task and rejects a repeat send', () => {
		const s = store();
		const sent = s.sendDraft(camille, 1);
		expect(sent.status).toBe('sent');
		expect(sent.receipt).toEqual({ at: personalMockClock, mock: true, editedByUser: false });
		expect(s.snapshot().replyTasks.find((task) => task.id === 'task-camille')?.column).toBe('done');
		expect(errorKind(() => s.sendDraft(camille, 1))).toBe('revision-conflict');
		expect(s.deliveries()).toHaveLength(1);
	});

	test('discarding closes the task without any delivery', () => {
		const s = store();
		const discarded = s.discardDraft(garage, 1);
		expect(discarded.status).toBe('discarded');
		expect(s.deliveries()).toHaveLength(0);
		expect(s.snapshot().replyTasks.find((task) => task.id === 'task-garage')?.column).toBe('done');
	});

	test('a stale revision after an edit is a conflict', () => {
		const s = store();
		s.editDraft(camille, 1, 'First edit');
		expect(errorKind(() => s.sendDraft(camille, 1))).toBe('revision-conflict');
	});

	test('an unknown draft id is not found', () => {
		expect(errorKind(() => store().sendDraft('00000000-0000-4000-8000-000000000099', 1))).toBe(
			'not-found'
		);
	});

	test('a failed delivery can be retried at its current revision', () => {
		const s = store();
		expect(s.sendDraft(henri, 1).status).toBe('sent');
	});

	test('a chess reply in Dad chat creates an unsent Send card with zero deliveries', () => {
		const s = store();
		const card = s.sendAgentChatMessage('dad', 'Nf3');
		expect(card).toMatchObject({ status: 'draft', channel: 'iMessage', to: 'Dad', body: 'Nf3' });
		expect(s.snapshot().drafts.some((draft) => draft.id === card.id)).toBe(true);
		expect(s.deliveries()).toHaveLength(0);
	});
});

describe('PersonalMockStore zero real calls', () => {
	test('reads, edits, sends, discards and agent or channel changes never reach a real adapter or fetch', () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
			throw new Error('fetch called in mock mode');
		});
		const s = store();
		s.snapshot();
		s.editDraft(camille, 1, 'Edited');
		s.sendDraft(camille, 2);
		s.discardDraft(garage, 1);
		const agent = s.createAgent({ name: 'Harbor Kids', scope: 'personal' });
		s.addTool(agent.id, 'Calendar');
		s.addChannel(agent.id, 'iMessage');
		s.removeChannel(agent.id, 'iMessage');
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(s.deliveries()).toHaveLength(1);
	});

	test('the snapshot is a copy, so callers cannot change store state', () => {
		const s = store();
		s.snapshot().drafts[0].body = 'tampered';
		expect(s.listDrafts()[0].body).not.toBe('tampered');
	});
});

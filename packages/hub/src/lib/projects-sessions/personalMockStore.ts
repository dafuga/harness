// @harness-uid u_5lhnerjg42
import {
	createPersonalFixtureState,
	personalDraftId,
	personalMockClock
} from './personalMockFixtures';
import {
	PersonalMockStoreError,
	type PersonalAgent,
	type PersonalDelivery,
	type PersonalDraft,
	type PersonalMockSnapshot,
	type PersonalMockStoreOptions,
	type PersonalScope,
	type PersonalSendPort,
	type PersonalStoreState,
	type PersonalToolReadPort
} from './personalMockStore.types';
import type { CreateLiveAgentInput } from './hubPersonalStore.types';

/**
 * In-memory Work/Personal store for HARNESS_PERSONAL_MOCK=1. Reads and sends go through mock
 * ports that only touch this object, so no network call or real adapter is ever involved.
 */
export class PersonalMockStore {
	private readonly state: PersonalStoreState = createPersonalFixtureState();
	private readonly now: () => string;
	private readonly toolRead: PersonalToolReadPort;
	private readonly sendPort: PersonalSendPort;

	constructor(options: PersonalMockStoreOptions = {}) {
		this.now = options.now ?? (() => personalMockClock);
		this.toolRead = {
			read: () =>
				clone({ reminders: this.state.reminders, calendarItems: this.state.calendarItems })
		};
		this.sendPort = { deliver: (message) => recordDelivery(this.state, message, this.now()) };
	}

	snapshot(): PersonalMockSnapshot {
		const { reminders, calendarItems } = this.toolRead.read();
		const { scope, agents, drafts, replyTasks, chess } = this.state;
		return clone({
			mock: true,
			scope,
			agents,
			drafts,
			replyTasks,
			reminders,
			calendarItems,
			chess
		});
	}

	listDrafts(): PersonalDraft[] {
		return clone(this.state.drafts);
	}

	/** Every fake delivery made so far. Discard and stale sends add none. */
	deliveries(): PersonalDelivery[] {
		return clone(this.state.deliveries);
	}

	setScope(scope: PersonalScope): PersonalScope {
		this.state.scope = scope;
		return scope;
	}

	createAgent(input: CreateLiveAgentInput): PersonalAgent {
		const agent = newAgent(`agent-${this.nextSequence()}`, input);
		this.state.agents.push(agent);
		return clone(agent);
	}

	addTool(agentId: string, tool: string): PersonalAgent {
		return withAgent(this.state, agentId, (agent) => addUnique(agent.tools, tool));
	}

	addChannel(agentId: string, channel: string): PersonalAgent {
		return withAgent(this.state, agentId, (agent) => addUnique(agent.channels, channel));
	}

	removeChannel(agentId: string, channel: string): PersonalAgent {
		return withAgent(this.state, agentId, (agent) => {
			agent.channels = agent.channels.filter((existing) => existing !== channel);
		});
	}

	/** A chat message from Daniel becomes an editable, unsent Send card. Nothing is delivered. */
	sendAgentChatMessage(agentId: string, text: string): PersonalDraft {
		const agent = findAgent(this.state, agentId);
		const id = personalDraftId(this.nextSequence());
		const draft = chatCard(id, agent, text, this.now());
		this.state.drafts.push(draft);
		return clone(draft);
	}

	editDraft(id: string, revision: number, body: string): PersonalDraft {
		const draft = openDraft(this.state, id, revision);
		draft.body = body;
		draft.editedByUser = true;
		draft.revision += 1;
		draft.history.push({ at: this.now(), kind: 'edited' });
		return clone(draft);
	}

	/** Sends once: the revision bump makes a repeat send with the old revision a conflict. */
	sendDraft(id: string, revision: number): PersonalDraft {
		const draft = openDraft(this.state, id, revision);
		const { at } = this.sendPort.deliver({
			channel: draft.channel,
			to: draft.to,
			body: draft.body
		});
		Object.assign(draft, {
			status: 'sent',
			failureReason: null,
			receipt: { at, mock: true, editedByUser: draft.editedByUser },
			revision: draft.revision + 1
		});
		draft.history.push({ at, kind: 'sent' });
		closeReplyTask(this.state, draft);
		return clone(draft);
	}

	discardDraft(id: string, revision: number): PersonalDraft {
		const draft = openDraft(this.state, id, revision);
		draft.status = 'discarded';
		draft.revision += 1;
		draft.history.push({ at: this.now(), kind: 'discarded' });
		closeReplyTask(this.state, draft);
		return clone(draft);
	}

	private nextSequence(): number {
		this.state.sequence += 1;
		return this.state.sequence;
	}
}

function newAgent(id: string, input: CreateLiveAgentInput): PersonalAgent {
	const follows = input.follows?.filter(Boolean) ?? [];
	const instructions = input.instructions?.trim();
	return {
		id,
		name: input.name,
		kind: follows.length === 1 ? 'person' : 'agent',
		scope: input.scope,
		...(instructions && { instructions }),
		follows,
		tools: input.tools?.filter(Boolean) ?? [],
		channels: []
	};
}

/** An unsent iMessage card addressed to the agent's contact. */
function chatCard(id: string, agent: PersonalAgent, text: string, at: string): PersonalDraft {
	return {
		id,
		revision: 1,
		agentId: agent.id,
		channel: 'iMessage',
		to: agent.name,
		body: text,
		originalBody: text,
		status: 'draft',
		editedByUser: false,
		replyTaskId: null,
		failureReason: null,
		receipt: null,
		history: [{ at, kind: 'created' }]
	};
}

function recordDelivery(
	state: PersonalStoreState,
	message: { channel: string; to: string; body: string },
	at: string
): { at: string } {
	state.deliveries.push({ ...message, at });
	return { at };
}
const clone = <T>(value: T): T => structuredClone(value);
const addUnique = (list: string[], value: string) => {
	if (!list.includes(value)) list.push(value);
};
function withAgent(state: PersonalStoreState, agentId: string, change: (a: PersonalAgent) => void) {
	const agent = findAgent(state, agentId);
	change(agent);
	return clone(agent);
}

function findAgent(state: PersonalStoreState, agentId: string): PersonalAgent {
	const agent = state.agents.find((c) => c.id === agentId);
	if (!agent) throw new PersonalMockStoreError('not-found', `agent ${agentId} not found`);
	return agent;
}
function findDraft(state: PersonalStoreState, id: string): PersonalDraft {
	const draft = state.drafts.find((c) => c.id === id);
	if (!draft) throw new PersonalMockStoreError('not-found', `draft ${id} not found`);
	return draft;
}
function openDraft(state: PersonalStoreState, id: string, revision: number): PersonalDraft {
	const draft = findDraft(state, id);
	if ((draft.status !== 'draft' && draft.status !== 'failed') || draft.revision !== revision)
		throw new PersonalMockStoreError(
			'revision-conflict',
			'the Send card changed; reload and try again'
		);
	return draft;
}

function closeReplyTask(state: PersonalStoreState, draft: PersonalDraft): void {
	const task = state.replyTasks.find((candidate) => candidate.id === draft.replyTaskId);
	if (task) task.column = 'done';
}

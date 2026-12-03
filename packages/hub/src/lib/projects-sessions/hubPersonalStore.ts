// @harness-uid u_btcrbmwhm5
// @harness-uid u_hpstor01ct
import { z } from 'zod';
import { overviewKey } from '../../routes/api/tracker-overview/trackerOverviewCache';
import { PersonalMockStoreError } from './PersonalMockStoreError';
import type { PersonalAgent, PersonalScope } from './personalMockStore.types';
import type {
	CreateLiveAgentInput,
	LivePersonalSnapshot,
	PersistedPersonalState,
	PersonalBucket
} from './hubPersonalStore.types';

const prefix = 'hub-personal/v1/';
const MAX_AGENTS = 50;
const MAX_LIST = 24;

const agentSchema = z.object({
	id: z.string().min(1).max(80),
	name: z.string().min(1).max(80),
	kind: z.enum(['person', 'agent']),
	scope: z.enum(['work', 'personal']),
	instructions: z.string().max(1000).optional(),
	follows: z.array(z.string().min(1).max(80)).max(MAX_LIST),
	tools: z.array(z.string().min(1).max(80)).max(MAX_LIST),
	channels: z.array(z.string().min(1).max(80)).max(MAX_LIST)
});

const stateSchema = z.object({
	scope: z.enum(['work', 'personal', 'both']),
	agents: z.array(agentSchema).max(MAX_AGENTS),
	sequence: z.number().int().min(0)
});

function defaultState(): PersistedPersonalState {
	return { scope: 'both', agents: [], sequence: 0 };
}

function toSnapshot(state: PersistedPersonalState): LivePersonalSnapshot {
	return {
		mock: false,
		scope: state.scope,
		agents: state.agents,
		drafts: [],
		replyTasks: [],
		reminders: [],
		calendarItems: [],
		chess: null
	};
}

function cleanList(values: readonly string[] | undefined): string[] {
	if (!values) return [];
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of values) {
		const trimmed = raw.trim();
		if (!trimmed || seen.has(trimmed)) continue;
		seen.add(trimmed);
		out.push(trimmed);
		if (out.length >= MAX_LIST) break;
	}
	return out;
}

async function personalKey(ownerId: string): Promise<string> {
	const key = await overviewKey(ownerId);
	return prefix + key.split('/').at(-1);
}

/** Owner-only persistent Work/Personal store backed by the Hub bucket (synced across devices). */
export class HubPersonalStore {
	constructor(
		private readonly bucket: PersonalBucket,
		private readonly ownerId: string
	) {}

	async snapshot(): Promise<LivePersonalSnapshot> {
		return toSnapshot(await this.readState());
	}

	async setScope(scope: PersonalScope): Promise<LivePersonalSnapshot> {
		return this.update((state) => {
			state.scope = scope;
		});
	}

	async createAgent(input: CreateLiveAgentInput): Promise<LivePersonalSnapshot> {
		return this.update((state) => {
			if (state.agents.length >= MAX_AGENTS) {
				throw new PersonalMockStoreError('revision-conflict', 'agent limit reached');
			}
			state.sequence += 1;
			const follows = cleanList(input.follows);
			const agent: PersonalAgent = {
				id: `agent-${state.sequence}`,
				name: input.name.trim(),
				kind: follows.length === 1 ? 'person' : 'agent',
				scope: input.scope,
				...(input.instructions?.trim() && { instructions: input.instructions.trim() }),
				follows,
				tools: cleanList(input.tools),
				channels: []
			};
			state.agents.push(agent);
		});
	}

	async addTool(agentId: string, tool: string): Promise<LivePersonalSnapshot> {
		return this.updateAgent(agentId, (agent) => {
			const clean = tool.trim();
			if (clean && !agent.tools.includes(clean) && agent.tools.length < MAX_LIST) {
				agent.tools.push(clean);
			}
		});
	}

	async addChannel(agentId: string, channel: string): Promise<LivePersonalSnapshot> {
		return this.updateAgent(agentId, (agent) => {
			const clean = channel.trim();
			if (clean && !agent.channels.includes(clean) && agent.channels.length < MAX_LIST) {
				agent.channels.push(clean);
			}
		});
	}

	async removeChannel(agentId: string, channel: string): Promise<LivePersonalSnapshot> {
		return this.updateAgent(agentId, (agent) => {
			agent.channels = agent.channels.filter((existing) => existing !== channel);
		});
	}

	private async readState(): Promise<PersistedPersonalState> {
		const stored = await this.bucket.get(await personalKey(this.ownerId));
		if (!stored) return defaultState();
		try {
			const parsed = stateSchema.safeParse(JSON.parse(await stored.text()));
			return parsed.success ? parsed.data : defaultState();
		} catch {
			return defaultState();
		}
	}

	private async update(
		mutate: (state: PersistedPersonalState) => void
	): Promise<LivePersonalSnapshot> {
		const state = await this.readState();
		mutate(state);
		await this.bucket.put(await personalKey(this.ownerId), JSON.stringify(state), {
			httpMetadata: { contentType: 'application/json' }
		});
		return toSnapshot(state);
	}

	private updateAgent(
		agentId: string,
		mutate: (agent: PersonalAgent) => void
	): Promise<LivePersonalSnapshot> {
		return this.update((state) => {
			const agent = state.agents.find((candidate) => candidate.id === agentId);
			if (!agent) throw new PersonalMockStoreError('not-found', `agent ${agentId} not found`);
			mutate(agent);
		});
	}
}

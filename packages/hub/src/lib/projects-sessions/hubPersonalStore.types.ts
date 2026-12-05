// @harness-uid u_btcrbmwhm5
// @harness-uid u_hpstor01ty
import type { PersonalAgent, PersonalAgentScope, PersonalScope } from './personalMockStore.types';

export interface PersonalBucket {
	get(key: string): Promise<{ text(): Promise<string> } | null>;
	put(
		key: string,
		value: string,
		options?: { httpMetadata?: { contentType?: string } }
	): Promise<unknown>;
}

export interface CreateLiveAgentInput {
	name: string;
	scope: PersonalAgentScope;
	instructions?: string;
	follows?: string[];
	tools?: string[];
}

export interface PersistedPersonalState {
	scope: PersonalScope;
	agents: PersonalAgent[];
	sequence: number;
}

export interface LivePersonalSnapshot {
	mock: false;
	scope: PersonalScope;
	agents: PersonalAgent[];
	drafts: [];
	replyTasks: [];
	reminders: [];
	calendarItems: [];
	chess: null;
}

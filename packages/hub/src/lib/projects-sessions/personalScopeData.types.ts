import type { PersonalSnapshot } from './personalMockStore.types';

export type HubScope = 'work' | 'personal' | 'both';

export interface SetScopeResult {
	scope: HubScope;
}

export interface PersonalScopeDataModule {
	setScope(scope: string): SetScopeResult;
	readWorkspace(): PersonalSnapshot | {
		mock: false;
		scope: 'both';
		agents: [];
		drafts: [];
		replyTasks: [];
		reminders: [];
		calendarItems: [];
		chess: null;
	};
}

export interface PersonalTask {
	id: string;
	title: string;
	createdAt: string;
	done: boolean;
}
export interface PersonalSnapshot {
	version: 1;
	owner: string;
	tasks: PersonalTask[];
}
export type PersonalTasksReply =
	| { version: 1; status: 'ready'; tasks: PersonalTask[] }
	| { version: 1; status: 'unavailable' | 'refused' };
export type Command =
	| { action: 'list' }
	| { action: 'create'; id: string; title: string }
	| { action: 'complete' | 'reopen'; id: string };

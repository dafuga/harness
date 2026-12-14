import type { HomeOpenAsk } from './v13LinkedReadsAdapter';

export interface LiveTaskDetailValue {
	task: {
		card: {
			id: string;
			title: string;
			project?: string | null;
			state?: string | null;
			now?: string | null;
			owner?: string | null;
			computer?: string | null;
			model?: string | null;
			due?: string | null;
			pr?: string | null;
			updatedAt?: string | null;
		};
		notes?: Array<{ text: string; author?: string | null; time?: string | null }>;
		ask?: HomeOpenAsk | null;
	} | null;
	readAt: string;
	changedAt: string;
}

export interface LiveChiefMessagesValue {
	messages: Array<{
		id: string;
		role?: 'user' | 'assistant';
		author?: string | null;
		text: string;
		time?: string | null;
		createdAt?: string | null;
		replyTo?: string | null;
		status?: string | null;
	}>;
	readAt: string;
	changedAt: string;
	unreadable: number;
}

export interface LiveRemindersValue {
	reminders: Array<{
		itemId: string;
		title: string;
		at?: string | null;
		due?: string | null;
		allDay?: boolean;
		group?: string | null;
		project?: string | null;
		repeats?: string | boolean | null;
		updatedAt?: string | null;
	}>;
	total: number;
	readAt: string;
	changedAt: string;
	unreadable: number;
}

export interface LiveAgentsValue {
	agents: Array<{
		id: string;
		name: string;
		state: string;
		task?: string | null;
		machine?: string | null;
		model?: string | null;
		since?: string | null;
		question?: string | null;
	}>;
	total: number;
	readAt: string;
	changedAt: string;
	unreadable: number;
}

export interface LivePlansValue {
	plans: Array<{
		id: string;
		title: string;
		project?: string | null;
		state: string;
		stage?: string | null;
		planning?: boolean;
		total?: number;
		done?: number;
		steps?: Array<{ id?: string; title: string; done?: boolean; status?: string }>;
		updatedAt?: string | null;
	}>;
	total: number;
	readAt: string;
	changedAt: string;
	unreadable: number;
}

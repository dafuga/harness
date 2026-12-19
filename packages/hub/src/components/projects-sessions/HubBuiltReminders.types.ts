// @harness-uid u_idmjszhc22
import type {
	HomeChatReceipt,
	HomeRun,
	HomeReminder,
	SendHomeChat
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import type { NewReminderInput } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';
import type { PersonalWorkspaceReminder } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
import type { OpenHomeCosChat } from '$reports/components/projects-sessions/hub-home/hubHomeChatContext.types';

export interface HubBuiltRemindersProps {
	/** Tracker reminders from the linked Mac; null while unread. */
	reminders: HomeReminder[] | null;
	runs?: HomeRun[] | null;
	/** Reminders kept in the personal workspace store. */
	stored: PersonalWorkspaceReminder[];
	scope: HubScope;
	now: number;
	send: SendHomeChat;
	receipt: (id: string) => Promise<HomeChatReceipt>;
	/** The old page's New reminder save; without it New reminder asks Chief of Staff. */
	createReminder?: (input: NewReminderInput) => Promise<void>;
	openChat?: OpenHomeCosChat;
}

export interface HubRemindersPageProps {
	liveReminders?: { id: string; title: string; dueAt: string; receiptState: string }[];
	linked?: boolean;
}

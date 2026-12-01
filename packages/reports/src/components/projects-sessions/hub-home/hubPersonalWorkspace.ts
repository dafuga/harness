// @harness-uid u_6gputhxcuc
import {
	countDueLists,
	projectListsToCalendarEntries
} from '$reports/lib/projects-sessions/hub-home/hubLists';
import type { HubListsSnapshot } from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import type { HubCalendarEntry } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';
import type { HubArea } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import type { HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
import type { HomeView } from './hubHomeView.types';
import type { HubDashboardTile, HubGlobalAlerts } from './hubPagesShell.types';
import type { HubReplyTask } from './hubReplyTasks.types';
import type {
	PersonalWorkspaceAgent,
	PersonalWorkspaceDraft,
	PersonalWorkspaceReplyTask,
	PersonalWorkspaceSnapshot
} from './hubPersonalWorkspace.types';

export {
	buildAgentDetail,
	defaultChannelOptions,
	mergedAgentSummaries
} from './hubPersonalAgentsProjection';

const CHANNELS = new Set('gmail slack imessage sms telegram github-comment post'.split(' '));

/** Converts a store draft into the shared HomeOutgoingDraft shape used by HubSendCard. */
export function toOutgoingDraft(draft: PersonalWorkspaceDraft): HomeOutgoingDraft {
	const channel = (
		CHANNELS.has(draft.channel) ? draft.channel : 'imessage'
	) as HomeOutgoingDraft['message']['channel'];
	const status = draft.status === 'failed' ? 'draft' : draft.status;
	const delivery = draft.status === 'failed' ? 'failed' : 'idle';
	return {
		id: draft.id,
		revision: draft.revision,
		status,
		delivery,
		reason: draft.failureReason ?? undefined,
		receipt: draft.receipt ? { url: draft.receipt.url } : null,
		message: {
			channel,
			account: channel === 'gmail' ? 'you@example.com' : `your ${draft.channel}`,
			to: [draft.to],
			cc: [],
			subject: channel === 'gmail' ? `Re: ${draft.to}` : undefined,
			body: draft.body
		}
	};
}

/** Mock lists run on their own fixed clock; live lists share the page's clock. */
export function listsNow(view: HomeView, lists: HubListsSnapshot | null): number {
	return lists?.mock ? Date.parse(lists.nowIso) : view.now;
}

function countDueReminders(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null,
	lists: HubListsSnapshot | null
): number {
	const dates = [
		...(view.reminders ?? []).map((reminder) => reminder.at),
		...(personal?.reminders ?? []).map((reminder) => reminder.dueAt)
	];
	const due = dates.filter((at) => Date.parse(at) <= view.now).length;
	return due + countDueLists(lists?.lists ?? [], listsNow(view, lists));
}

/** Global alerts always count both Work and Personal so nothing is hidden by the switch. */
export function buildGlobalAlerts(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null,
	lists: HubListsSnapshot | null = null
): HubGlobalAlerts {
	const machines = view.computers?.snapshot?.liveOverview?.machines ?? [];
	const overloaded = machines.filter((machine) => machine.status === 'overloaded').length;
	const openReplies = (personal?.replyTasks ?? []).filter((task) => task.column !== 'done').length;
	return {
		overloaded,
		needsYou: view.openAsks.length + openReplies,
		remindersDue: countDueReminders(view, personal, lists)
	};
}

function countByScope(agents: readonly PersonalWorkspaceAgent[], scope: HubArea): number {
	return agents.filter((agent) => agent.scope === scope).length;
}

function liveWorkTotals(view: HomeView) {
	const live = view.computers?.snapshot?.liveOverview;
	const projects = live ? live.projects : [];
	return {
		blocked: projects.reduce((sum, entry) => sum + entry.counts.blocked, 0),
		progress: projects.reduce((sum, entry) => sum + entry.counts.in_progress, 0)
	};
}

/** Builds the four scoped Home dashboard tiles (Needs you, Blocked, In progress, Agents). */
export function buildDashboardTiles(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null
): HubDashboardTile[] {
	const totals = liveWorkTotals(view);
	const replyTasks = personal ? personal.replyTasks : [];
	const personalList = personal ? personal.agents : [];
	const openReplies = replyTasks.filter((task) => task.column !== 'done').length;
	const workAgents = view.agents?.length || countByScope(personalList, 'work');
	return [
		{ id: 'needs-you', label: 'Needs you', work: view.openAsks.length, personal: openReplies },
		{ id: 'blocked', label: 'Blocked', work: totals.blocked, personal: 0 },
		{ id: 'in-progress', label: 'In progress', work: totals.progress, personal: 0 },
		{
			id: 'agents',
			label: 'Agents',
			work: workAgents,
			personal: countByScope(personalList, 'personal')
		}
	];
}

function liveReminderEntries(view: HomeView): HubCalendarEntry[] {
	return (view.reminders ?? []).map((reminder) => ({
		id: `live-${reminder.itemId}`,
		title: reminder.title,
		at: reminder.at,
		area: reminder.group === 'personal' ? 'personal' : 'work',
		kind: 'reminder',
		context: reminder.project || (reminder.group === 'personal' ? 'Personal' : 'Work'),
		allDay: reminder.allDay
	}));
}

function personalCalendarEntries(personal: PersonalWorkspaceSnapshot | null): HubCalendarEntry[] {
	if (!personal) return [];
	const reminders: HubCalendarEntry[] = personal.reminders.map((item) => ({
		id: item.id,
		title: item.title,
		at: item.dueAt,
		area: item.scope,
		kind: 'reminder',
		context: item.context ?? (item.scope === 'personal' ? 'Chores' : 'Work')
	}));
	const events: HubCalendarEntry[] = personal.calendarItems.map((item) => ({
		id: item.id,
		title: item.title,
		at: item.startsAt,
		area: item.scope,
		kind: 'task',
		context: item.context ?? (item.scope === 'personal' ? 'Personal' : 'Work')
	}));
	return [...reminders, ...events];
}

/** Combines live Hub reminders, personal reminders/calendar items and due lists. */
export function mergedCalendarEntries(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null,
	lists: HubListsSnapshot | null = null
): HubCalendarEntry[] {
	return [
		...liveReminderEntries(view),
		...personalCalendarEntries(personal),
		...projectListsToCalendarEntries(lists?.lists ?? [])
	];
}

function historyText(kind: string, agentName: string, override?: string): string {
	if (override) return override;
	if (kind === 'created') return `${agentName} drafted the reply`;
	if (kind === 'edited') return 'You edited the text';
	if (kind === 'sent') return 'You sent the reply';
	if (kind === 'discarded') return 'You discarded the reply';
	return 'Delivery failed';
}

function toReplyPair(
	item: PersonalWorkspaceReplyTask,
	rawDraft: PersonalWorkspaceDraft,
	agent: PersonalWorkspaceAgent | undefined
): { task: HubReplyTask; draft: HomeOutgoingDraft; area: HubArea } {
	const area: HubArea = agent?.scope ?? 'personal';
	const agentName = agent?.name ?? item.agentId;
	const task: HubReplyTask = {
		id: item.id,
		title: item.title,
		area,
		agent: { id: item.agentId, label: agentName },
		editedByUser: rawDraft.editedByUser,
		received: {
			from: item.senderName ?? rawDraft.to,
			channel: rawDraft.channel,
			at: item.receivedAt ?? rawDraft.history[0]?.at ?? 'Today',
			text: item.receivedBody ?? `Waiting on your reply to ${rawDraft.to}.`
		},
		history: rawDraft.history.map((entry) => ({
			at: entry.at.slice(11, 16) || entry.at,
			text: historyText(entry.kind, agentName, entry.text)
		}))
	};
	return { task, draft: toOutgoingDraft(rawDraft), area };
}

/** Builds HubReplyTask view records paired with HomeOutgoingDraft for list cards and detail. */
export function buildReplyPairs(
	personal: PersonalWorkspaceSnapshot | null
): Array<{ task: HubReplyTask; draft: HomeOutgoingDraft; area: HubArea }> {
	if (!personal) return [];
	const agents = new Map(personal.agents.map((agent) => [agent.id, agent]));
	const drafts = new Map(personal.drafts.map((draft) => [draft.id, draft]));
	const pairs: Array<{ task: HubReplyTask; draft: HomeOutgoingDraft; area: HubArea }> = [];
	for (const item of personal.replyTasks) {
		const rawDraft = drafts.get(item.draftId);
		if (rawDraft) pairs.push(toReplyPair(item, rawDraft, agents.get(item.agentId)));
	}
	return pairs;
}

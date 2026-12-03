// @harness-uid u_qw7hofbasq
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

import {
	buildAgentDetail,
	defaultChannelOptions,
	mergedAgentSummaries
} from './hubPersonalAgentsProjection';

export { buildAgentDetail, defaultChannelOptions, mergedAgentSummaries };

const CHANNELS = new Set([
	'gmail',
	'slack',
	'imessage',
	'sms',
	'telegram',
	'github-comment',
	'post'
]);

export function toOutgoingDraft(draft: PersonalWorkspaceDraft): HomeOutgoingDraft {
	const channel = (
		CHANNELS.has(draft.channel) ? draft.channel : 'imessage'
	) as HomeOutgoingDraft['message']['channel'];
	return {
		id: draft.id,
		revision: draft.revision,
		status: draft.status === 'failed' ? 'draft' : draft.status,
		delivery: draft.status === 'failed' ? 'failed' : 'idle',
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

export function buildGlobalAlerts(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null
): HubGlobalAlerts {
	const machines = view.computers?.snapshot?.liveOverview?.machines ?? [];
	const openReplies = (personal?.replyTasks ?? []).filter((t) => t.column !== 'done').length;
	const dueLive = (view.reminders ?? []).filter((r) => Date.parse(r.at) <= view.now).length;
	const duePersonal = (personal?.reminders ?? []).filter(
		(r) => Date.parse(r.dueAt) <= view.now
	).length;
	return {
		overloaded: machines.filter((m) => m.status === 'overloaded').length,
		needsYou: view.openAsks.length + openReplies,
		remindersDue: dueLive + duePersonal
	};
}

function liveAreaTotals(view: HomeView) {
	const projects = view.computers?.snapshot?.liveOverview?.projects ?? [];
	const sum = (area: HubArea, field: 'blocked' | 'in_progress') =>
		projects
			.filter((p) => (p.area ?? 'work') === area)
			.reduce((total, p) => total + p.counts[field], 0);
	return {
		workBlocked: sum('work', 'blocked'),
		personalBlocked: sum('personal', 'blocked'),
		workProgress: sum('work', 'in_progress'),
		personalProgress: sum('personal', 'in_progress')
	};
}

export function buildDashboardTiles(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null
): HubDashboardTile[] {
	const t = liveAreaTotals(view);
	const openReplies = (personal?.replyTasks ?? []).filter((x) => x.column !== 'done').length;
	const workAsks = view.openAsks.filter((a) => a.area !== 'personal').length;
	const personalAsks = view.openAsks.length - workAsks;
	const agents = mergedAgentSummaries(view, personal);
	const workAgents = agents.filter((a) => a.area === 'work').length;
	return [
		{ id: 'needs-you', label: 'Needs you', work: workAsks, personal: personalAsks + openReplies },
		{ id: 'blocked', label: 'Blocked', work: t.workBlocked, personal: t.personalBlocked },
		{ id: 'in-progress', label: 'In progress', work: t.workProgress, personal: t.personalProgress },
		{ id: 'agents', label: 'Agents', work: workAgents, personal: agents.length - workAgents }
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
	return [
		...personal.reminders.map((i) => ({
			id: i.id,
			title: i.title,
			at: i.dueAt,
			area: i.scope,
			kind: 'reminder' as const,
			context: i.context ?? (i.scope === 'personal' ? 'Chores' : 'Work')
		})),
		...personal.calendarItems.map((i) => ({
			id: i.id,
			title: i.title,
			at: i.startsAt,
			area: i.scope,
			kind: 'task' as const,
			context: i.context ?? (i.scope === 'personal' ? 'Personal' : 'Work')
		}))
	];
}

function liveTaskDueEntries(view: HomeView): HubCalendarEntry[] {
	const cards = view.computers?.snapshot?.liveOverview?.board?.cards ?? [];
	const reminded = new Set((view.reminders ?? []).map((r) => r.itemId));
	return cards
		.filter((c) => c.column !== 'done' && Boolean(c.due) && !reminded.has(c.row.itemId))
		.map((c) => ({
			id: `due-${c.row.itemId}`,
			title: c.row.title,
			at: c.due!,
			area: c.area ?? 'work',
			kind: 'task' as const,
			context: c.project
		}));
}

export function mergedCalendarEntries(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null
): HubCalendarEntry[] {
	return [
		...liveReminderEntries(view),
		...liveTaskDueEntries(view),
		...personalCalendarEntries(personal)
	];
}

const HISTORY_LABELS: Record<string, string> = {
	edited: 'You edited the text',
	sent: 'You sent the reply',
	discarded: 'You discarded the reply'
};

function historyText(kind: string, agentName: string, override?: string): string {
	return (
		override ??
		(kind === 'created'
			? `${agentName} drafted the reply`
			: (HISTORY_LABELS[kind] ?? 'Delivery failed'))
	);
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
		history: rawDraft.history.map((e) => ({
			at: e.at.slice(11, 16) || e.at,
			text: historyText(e.kind, agentName, e.text)
		}))
	};
	return { task, draft: toOutgoingDraft(rawDraft), area };
}

export function buildReplyPairs(
	personal: PersonalWorkspaceSnapshot | null
): Array<{ task: HubReplyTask; draft: HomeOutgoingDraft; area: HubArea }> {
	if (!personal) return [];
	const agents = new Map(personal.agents.map((a) => [a.id, a]));
	const drafts = new Map(personal.drafts.map((d) => [d.id, d]));
	return personal.replyTasks.flatMap((item) => {
		const rawDraft = drafts.get(item.draftId);
		return rawDraft ? [toReplyPair(item, rawDraft, agents.get(item.agentId))] : [];
	});
}

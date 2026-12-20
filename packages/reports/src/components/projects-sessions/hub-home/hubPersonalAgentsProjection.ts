// @harness-uid u_4pplh2kths
import type { HomeView } from './hubHomeView.types';
import type {
	AgentStatus,
	AvailableChannelOption,
	PersonalAgentDetail,
	PersonalAgentSummary,
	PersonalToolKind
} from './personalAgents.types';
import type {
	PersonalWorkspaceAgent,
	PersonalWorkspaceSnapshot
} from './hubPersonalWorkspace.types';

const TOOL_KINDS: Record<string, PersonalToolKind> = {
	imessage: 'imessage',
	email: 'email',
	gmail: 'email',
	whatsapp: 'whatsapp',
	telegram: 'telegram',
	slack: 'slack',
	calendar: 'calendar',
	photos: 'photos'
};

const TOOL_TITLES: Record<PersonalToolKind, string> = {
	imessage: 'iMessage and SMS',
	email: 'Email',
	whatsapp: 'WhatsApp',
	telegram: 'Telegram',
	slack: 'Slack',
	calendar: 'Calendar',
	photos: 'Photos'
};

const DEFAULT_INSTRUCTIONS: Record<string, string> = {
	dad: 'Keep track of my messages with Dad and tell me when he is waiting on me. We play chess by message: show me a picture of the current position.',
	family:
		'Follow messages from family members, surface replies waiting on me, and draft short replies for approval.',
	chores: 'Track household reminders, car service, permits and recurring errands.',
	'uncle-henri': 'Follow chess games and correspondence with Uncle Henri.'
};

function followsText(follows: readonly string[]): string {
	if (!follows.length) return '';
	if (follows.length === 1) return `follows ${follows[0]}`;
	return `follows ${follows.length} people`;
}

function workAgentStatus(state: string): AgentStatus {
	if (state === 'needs-you') return { label: 'Needs you', tone: 'needs' };
	if (state === 'working') return { label: 'Working', tone: 'working' };
	return { label: 'Idle', tone: 'quiet' };
}

function personalAgentStatus(
	agentId: string,
	hasChess: boolean,
	hasOpenReply: boolean
): AgentStatus {
	if (hasChess) return { label: 'Your move', tone: 'needs' };
	if (hasOpenReply) return { label: 'Reply ready', tone: 'needs' };
	if (agentId === 'uncle-henri') return { label: 'His move', tone: 'quiet' };
	return { label: 'Working', tone: 'working' };
}

function personalAgentActivity(
	agent: PersonalWorkspaceAgent,
	chessSan: string | null,
	openReplyTitle: string | null
): string {
	if (chessSan) return `He played ${chessSan}`;
	if (openReplyTitle) return openReplyTitle;
	if (agent.follows.length) return `Watching messages with ${agent.follows.join(', ')}`;
	return 'Watching reminders and errands';
}

function toPersonalSummary(
	agent: PersonalWorkspaceAgent,
	personal: PersonalWorkspaceSnapshot
): PersonalAgentSummary {
	const chess = personal.chess && personal.chess.agentId === agent.id ? personal.chess : null;
	const openReply = personal.replyTasks.find(
		(task) => task.agentId === agent.id && task.column !== 'done'
	);
	const chessSan = chess?.lastMove?.san ?? null;
	return {
		id: agent.id,
		name: agent.name,
		area: agent.scope,
		status: personalAgentStatus(agent.id, Boolean(chess), Boolean(openReply)),
		activity: personalAgentActivity(agent, chessSan, openReply ? openReply.title : null),
		followsLabel: followsText(agent.follows)
	};
}

const TONE_RANK: Record<PersonalAgentSummary['status']['tone'], number> = {
	needs: 0,
	working: 1,
	quiet: 2
};

/** One person can arrive twice (an id and a display name); the busier entry is the agent. */
function sameNameRank(state: string, hasWork: boolean): number {
	if (state === 'needs-you') return 0;
	if (state === 'working') return 1;
	return hasWork ? 2 : 3;
}

type WorkAgent = NonNullable<HomeView['agents']>[number];

/** What a work agent is doing; an idle agent's pill already says so, so its line stays empty. */
function workActivity(agent: WorkAgent): string {
	if (agent.question) return `Asked: ${agent.question}`;
	return agent.task === 'No current Tracker item' ? '' : agent.task || '';
}

function toWorkSummary(agent: WorkAgent): PersonalAgentSummary {
	const { id, name, state } = agent;
	const status = workAgentStatus(state);
	return { id, name, area: 'work', status, activity: workActivity(agent), followsLabel: '' };
}

/** Keeps one entry per person, preferring the busier duplicate when a name arrives twice. */
function addWorkAgent(
	byId: Map<string, PersonalAgentSummary>,
	byName: Map<string, { id: string; rank: number }>,
	agent: WorkAgent
): void {
	const key = agent.name.trim().toLowerCase();
	const rank = sameNameRank(agent.state, Boolean(agent.question || agent.task || agent.itemId));
	const kept = byName.get(key);
	if (kept && kept.rank <= rank) return;
	if (kept) byId.delete(kept.id);
	byId.set(agent.id, toWorkSummary(agent));
	byName.set(key, { id: agent.id, rank });
}

// Home folds non-direct sessions under the first listed agent. Only Agents expands them.
// Keep the chat and detail roster unchanged and carry no messages or action payloads.
function directoryCard(row: WorkAgent) {
	const { model, machine, state, itemId } = row;
	return { agent: toWorkSummary(row), source: { model, machine, state, itemId } };
}
export type DirectoryAgent = PersonalAgentSummary & {
	directory?: ReturnType<typeof directoryCard>[];
};

function attachDirectory(view: HomeView, byId: Map<string, DirectoryAgent>) {
	const parent = [...byId.values()].find((agent) => agent.area === 'work');
	const snapshot = view.computers?.snapshot;
	if (!view.owner || !parent || !snapshot || snapshot.incomplete) return;
	parent.directory = snapshot.agents
		.filter(({ id }) => byId.get(id)?.area !== 'personal')
		.map(directoryCard);
}

/** Merges live work agents and personal/people agents for the Agents page. */
export function mergedAgentSummaries(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null
): DirectoryAgent[] {
	const byId = new Map<string, DirectoryAgent>();
	const byName = new Map<string, { id: string; rank: number }>();
	for (const agent of view.agents ?? []) addWorkAgent(byId, byName, agent);
	const seenNames = new Set([...byId.values()].map((entry) => entry.name.toLowerCase()));
	if (personal) {
		for (const agent of personal.agents) {
			if (!byId.has(agent.id) && !seenNames.has(agent.name.toLowerCase())) {
				byId.set(agent.id, toPersonalSummary(agent, personal));
				seenNames.add(agent.name.toLowerCase());
			}
		}
	}
	attachDirectory(view, byId);
	// Needs you first, then working, then idle: the order Daniel scans by.
	return [...byId.values()].sort(
		(left, right) => TONE_RANK[left.status.tone] - TONE_RANK[right.status.tone]
	);
}

function buildAgentTools(rawTools: readonly string[], followsNames: readonly string[]) {
	const readDetail = followsNames.length
		? `Reads messages with ${followsNames.join(', ')}`
		: 'Reads and adds events';
	return rawTools.map((tool) => {
		const kind = TOOL_KINDS[tool.toLowerCase()] ?? 'imessage';
		return { kind, title: TOOL_TITLES[kind], detail: readDetail, connected: kind !== 'whatsapp' };
	});
}

function buildAgentChannels(agentId: string, rawChannels: readonly string[]) {
	return rawChannels.map((name, idx) => {
		const kind = name.toLowerCase().includes('slack') ? 'Slack channel' : 'Telegram group';
		return {
			id: `${agentId}-ch-${idx}-${name}`,
			title: name,
			detail: `${kind} · ${4 + idx * 2} people · answers when mentioned`
		};
	});
}

function agentOpenTasks(agentId: string, personal: PersonalWorkspaceSnapshot | null) {
	if (!personal) return [];
	return personal.replyTasks
		.filter((task) => task.agentId === agentId && task.column !== 'done')
		.map((task) => ({
			id: task.id,
			title: task.title,
			meta: 'Reply ready',
			status: { label: 'Reply ready', tone: 'needs' as const }
		}));
}

/** Builds full detail data for HubAgentDetailPage from merged agent + personal state. */
export function buildAgentDetail(
	agentId: string,
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null
): PersonalAgentDetail | null {
	const summary = mergedAgentSummaries(view, personal).find((entry) => entry.id === agentId);
	if (!summary) return null;
	const raw = personal ? personal.agents.find((entry) => entry.id === agentId) : undefined;
	const followsNames = raw ? raw.follows : [];
	const follows = followsNames.map((name, idx) => ({ id: `${agentId}-p-${idx}`, name }));
	const fallbackText =
		DEFAULT_INSTRUCTIONS[agentId] ??
		`Help manage ${summary.name} conversations and tasks. Sending always waits in a Send card.`;
	return {
		...summary,
		instructions: raw?.instructions ?? fallbackText,
		follows,
		channels: buildAgentChannels(agentId, raw ? raw.channels : []),
		tasks: agentOpenTasks(agentId, personal),
		tools: buildAgentTools(raw ? raw.tools : [], followsNames)
	};
}

/** Standard channel catalog shown in Add to channel dialog. */
export function defaultChannelOptions(joined: readonly string[]): AvailableChannelOption[] {
	const has = new Set(joined.map((name) => name.toLowerCase()));
	const options: Omit<AvailableChannelOption, 'joined'>[] = [
		{ id: 'tg-family-chess', name: 'Family chess', platform: 'telegram', detail: '4 people' },
		{ id: 'tg-cousins', name: 'Cousins', platform: 'telegram', detail: '9 people' },
		{ id: 'tg-sailing', name: 'Sailing club', platform: 'telegram', detail: '23 people' },
		{ id: 'ms-sunday-lunch', name: 'Sunday lunch', platform: 'messenger', detail: '6 people' },
		{ id: 'sl-harness-ops', name: '#harness-ops', platform: 'slack', detail: '5 people' },
		{ id: 'sl-releases', name: '#releases', platform: 'slack', detail: '11 people' }
	];
	return options.map((opt) => ({ ...opt, joined: has.has(opt.name.toLowerCase()) }));
}

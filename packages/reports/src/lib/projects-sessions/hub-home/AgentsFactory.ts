import type {
	AgentChatSurface,
	AgentSessionInput,
	AgentsFactoryErrorCode,
	AgentsFactoryInput,
	AgentsFactoryResult,
	AgentStatusToken,
	ChatHandoffPayload,
	ClassifiedAgentCard,
	FormattedAgentCard,
	NormalizedAgentSession
} from './AgentsFactory.types';

export type * from './AgentsFactory.types';
export {
	DEFAULT_AGENT_STALE_MS,
	isAgentStatusStale,
	projectAgentCards,
	summarizeAgentCards
} from './agentCardProjection';

const PHONE_NAME_MAX = 28;

const STATUS_GROUPS: ReadonlyArray<readonly [AgentStatusToken, readonly string[]]> = [
	[
		'running',
		['active', 'running', 'busy', 'working', 'in_progress', 'executing', 'processing', 'online']
	],
	[
		'waiting',
		[
			'waiting',
			'waiting_input',
			'awaiting_input',
			'awaiting',
			'pending',
			'queued',
			'paused',
			'standby'
		]
	],
	['blocked', ['blocked', 'error', 'failed', 'failure', 'stuck', 'denied', 'rejected']],
	[
		'idle',
		['idle', 'inactive', 'offline', 'done', 'completed', 'complete', 'finished', 'stopped', 'ended']
	]
];
const STATUS_TOKENS = new Map<string, AgentStatusToken>(
	STATUS_GROUPS.flatMap(([token, names]) => names.map((name) => [name, token] as const))
);

function createAgentError(code: AgentsFactoryErrorCode, message: string): Error {
	return Object.assign(new Error(message), { code });
}

function readTrimmedString(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim().replace(/\s+/g, ' ');
	return trimmed.length > 0 ? trimmed : null;
}

function normalizeStatusText(raw: unknown): string {
	const value = readTrimmedString(raw);
	if (!value) throw createAgentError('UNKNOWN_STATUS', 'Unknown agent status.');
	return value.toLowerCase().replace(/[\s-]+/g, '_');
}

function truncatePhoneName(name: string): string {
	return name.length <= PHONE_NAME_MAX ? name : name.slice(0, PHONE_NAME_MAX - 1).trimEnd() + '…';
}

function firstString(values: readonly unknown[]): string | null {
	for (const value of values) {
		const text = readTrimmedString(value);
		if (text) return text;
	}
	return null;
}

function normalizeSession(raw: AgentSessionInput): NormalizedAgentSession | null {
	if (raw.authorized === false) return null;
	const id = firstString([raw.id, raw.sessionId, raw.agentId]);
	if (!id) return null;
	const status = normalizeStatusText(raw.status);
	if (!STATUS_TOKENS.has(status)) {
		throw createAgentError('UNKNOWN_STATUS', `Unknown agent status: ${status}`);
	}
	const canOpenChat = raw.canOpenChat !== false && raw.openChatAllowed !== false;
	return {
		id,
		currentTask: firstString([raw.currentTask, raw.current_task, raw.task, raw.title]),
		model: firstString([raw.model, raw.modelId, raw.model_id]),
		status,
		openChatTarget: canOpenChat ? readTrimmedString(raw.openChatTarget) : null,
		openChatLabel: readTrimmedString(raw.openChatLabel) ?? 'Open chat',
		canOpenChat,
		desktopDisplayName: readTrimmedString(raw.desktopDisplayName) ?? undefined,
		phoneDisplayName: readTrimmedString(raw.phoneDisplayName) ?? undefined
	};
}

/** @pure Reads and validates authorized agent sessions without mutating input. */
export function readAgentSessions(
	rawSessions: readonly AgentSessionInput[] | null | undefined
): NormalizedAgentSession[] {
	if (!Array.isArray(rawSessions)) {
		throw createAgentError('NO_AUTHORIZED_SESSIONS', 'No authorized agent sessions are available.');
	}
	const sessions: NormalizedAgentSession[] = [];
	for (const entry of rawSessions) {
		if (!entry || typeof entry !== 'object') continue;
		const normalized = normalizeSession(entry);
		if (normalized) sessions.push(normalized);
	}
	if (!sessions.length) {
		throw createAgentError('NO_AUTHORIZED_SESSIONS', 'No authorized agent sessions are available.');
	}
	return sessions;
}

/** @pure Maps a raw agent status string to a shared status token. */
export function classifyAgentStatus(rawStatus: unknown): AgentStatusToken {
	const key = normalizeStatusText(rawStatus);
	const token = STATUS_TOKENS.get(key);
	if (!token) {
		throw createAgentError('UNKNOWN_STATUS', `Unknown agent status: ${key}`);
	}
	return token;
}

/** @pure Formats authorized sessions into desktop/phone agent cards. */
export function formatAgentCards(
	sessions: readonly NormalizedAgentSession[]
): FormattedAgentCard[] {
	if (!sessions.length) {
		throw createAgentError('NO_AUTHORIZED_SESSIONS', 'No authorized agent sessions are available.');
	}
	return sessions.map((session) => {
		const desktopDisplayName =
			session.desktopDisplayName ?? session.currentTask ?? `Session ${session.id}`;
		const phoneDisplayName =
			session.phoneDisplayName ?? truncatePhoneName(session.currentTask ?? session.id);
		return {
			id: session.id,
			sessionId: session.id,
			desktopDisplayName,
			phoneDisplayName,
			currentTask: session.currentTask,
			model: session.model,
			status: session.status,
			openChatTarget: session.canOpenChat ? session.openChatTarget : null,
			openChatLabel: session.openChatLabel,
			canOpenChat: session.canOpenChat
		};
	});
}

/** @pure Classifies formatted cards using shared status tokens. */
export function classifyAgentCards(cards: readonly FormattedAgentCard[]): ClassifiedAgentCard[] {
	if (!cards.length) {
		throw createAgentError('NO_AUTHORIZED_SESSIONS', 'No authorized agent sessions are available.');
	}
	return cards.map((card) => ({ ...card, statusToken: classifyAgentStatus(card.status) }));
}

/** @pure Resolves chat handoffs; omits cards without an open chat target cleanly. */
export function resolveChatHandoffs(
	cards: readonly ClassifiedAgentCard[],
	surface: AgentChatSurface = 'desktop-overlay'
): ChatHandoffPayload[] {
	const presentation = surface === 'phone-sheet' ? 'full-screen-sheet' : 'bottom-right-overlay';
	const payloads: ChatHandoffPayload[] = [];
	for (const card of cards) {
		const target = card.canOpenChat ? readTrimmedString(card.openChatTarget) : null;
		if (!target) continue;
		const displayName = surface === 'phone-sheet' ? card.phoneDisplayName : card.desktopDisplayName;
		payloads.push({
			id: card.id,
			sessionId: card.sessionId,
			displayName,
			surface,
			presentation,
			target,
			label: card.openChatLabel
		});
	}
	return payloads;
}

function resolveOverallStatus(cards: readonly ClassifiedAgentCard[]): AgentStatusToken {
	if (cards.some((card) => card.statusToken === 'blocked')) return 'blocked';
	if (cards.some((card) => card.statusToken === 'running')) return 'running';
	if (cards.some((card) => card.statusToken === 'waiting')) return 'waiting';
	return 'idle';
}

/** @pure Executes the AgentsFactory pipeline without side effects. */
export function runAgentsFactory(input: AgentsFactoryInput): AgentsFactoryResult {
	try {
		const sessions = readAgentSessions(input.sessions);
		const formatted = formatAgentCards(sessions);
		const agentCards = classifyAgentCards(formatted);
		const handoffPayloads = resolveChatHandoffs(agentCards, input.surface ?? 'desktop-overlay');
		return {
			state: 'ready',
			overallStatus: resolveOverallStatus(agentCards),
			agentCards,
			handoffPayloads
		};
	} catch (cause) {
		const code = (cause as { code?: AgentsFactoryErrorCode }).code ?? 'NO_AUTHORIZED_SESSIONS';
		const message = cause instanceof Error ? cause.message : 'Agent data cannot be supplied.';
		return { state: 'failed', agentCards: [], handoffPayloads: [], error: { code, message } };
	}
}

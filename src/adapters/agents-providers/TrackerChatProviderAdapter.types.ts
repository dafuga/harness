// @harness-uid u_7u3fr5i4rh
import type { trackerClaudeAuthProblem } from '../projects-sessions/tracker-tmux-adapter/trackerManagedProviderCommands';
import type { AgyProcess } from './AgyChatSessionAdapter.types';

export interface TrackerChatSession {
	id: string;
	role: 'chat' | 'cos';
	provider: 'agy' | 'claude' | 'codex';
	model: string;
	effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
	node: string;
	project: string | null;
	item_id: string;
	conversation_id: string | null;
	state: 'active' | 'stopped';
	created_at: number;
	updated_at: number;
}

export interface TrackerChatProviderAdapterConfig {
	timeoutMs: number;
	/** The host must approve this exact local session, model, effort and isolated execution scope. */
	authorize: (row: Readonly<TrackerChatSession>) => boolean;
	/** Bind Tracker's configured provider hold to the owning store and clock. */
	providerHold: (cli: string, model: string) => string | null;
	/** Bind trackerClaudeAuthProblem to the same managed command and profile as spawn. */
	claudeAuthProblem: (
		signal: AbortSignal,
		row: Readonly<TrackerChatSession>
	) => ReturnType<typeof trackerClaudeAuthProblem>;
	/** Supply the scoped executable and environment. Never inherit the service environment. */
	spawn: (
		command: string,
		args: string[],
		environment: Record<string, string>,
		row: Readonly<TrackerChatSession>
	) => AgyProcess;
}

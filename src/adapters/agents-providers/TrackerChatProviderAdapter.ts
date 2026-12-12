// @harness-uid u_7u3fr5i4rh
import type { TrackerChatSession } from '../../services/projects-sessions/TrackerLocalApiService.types';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../utils/agents-providers/parseTrackerModelSpec';
import { AgyChatSessionAdapter, type ModelChatSessionAdapter } from './AgyChatSessionAdapter';
import { ClaudeChatSessionAdapter } from './ClaudeChatSessionAdapter';
import { CodexChatSessionAdapter } from './CodexChatSessionAdapter';
import type { TrackerChatProviderAdapterConfig } from './TrackerChatProviderAdapter.types';

/** Supply create as TrackerLocalApiService's chatAdapter. No default executable or approval. */
export class TrackerChatProviderAdapter {
	constructor(private readonly config: TrackerChatProviderAdapterConfig) {}
	readonly create = (input: Readonly<TrackerChatSession>): ModelChatSessionAdapter => {
		const { provider, effort } = input;
		const { cli, model } = parseTrackerModelSpec(input.model + ':' + effort, ladderFrom());
		if (input.state !== 'active' || cli !== (provider === 'agy' ? 'gemini' : provider))
			throw new TypeError('Invalid chat provider');
		const row = Object.freeze({ ...input, model });
		const check = () => {
			if (this.config.authorize(row) !== true || this.config.providerHold(cli, model) !== null)
				throw new TypeError('Chat unavailable');
		};
		check();
		const spawn = (command: string, args: string[], env: Record<string, string> = {}) => {
			check();
			return this.config.spawn(command, args, env, row);
		};
		const options = {
			model,
			effort,
			conversationId: row.conversation_id ?? undefined,
			timeoutMs: this.config.timeoutMs,
			spawn
		};
		if (provider === 'claude')
			return new ClaudeChatSessionAdapter({
				...options,
				sessionId: row.id,
				preflight: (signal) => {
					check();
					return this.config.claudeAuthProblem(signal, row);
				}
			});
		if (provider === 'codex') return new CodexChatSessionAdapter(options);
		const agy = new AgyChatSessionAdapter(options);
		const send = agy.sendTurn.bind(agy);
		agy.sendTurn = async (text) => {
			check();
			return send(text);
		};
		return agy;
	};
}

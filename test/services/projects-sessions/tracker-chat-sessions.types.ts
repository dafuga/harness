import type { ModelChatDelta } from '../../../src/adapters/agents-providers/AgyChatSessionAdapter.types';

export type TurnHandler = (text: string, emit: (delta: ModelChatDelta) => void) => Promise<string>;

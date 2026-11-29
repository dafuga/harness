// @harness-uid u_3kiwklf7uo
import type { CosClaudeSession } from '../../../adapters/projects-sessions/tracker-tmux-adapter/resolveCosClaudeSession.types';
import type { CosTranscriptEntry } from '../../../utils/projects-sessions/cosTranscript.types';

export interface CosTranscriptSource {
	session(signal: AbortSignal): Promise<CosClaudeSession | undefined>;
	read(session: CosClaudeSession): Promise<CosTranscriptEntry[] | undefined>;
}

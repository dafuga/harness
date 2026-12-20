export interface OrphanedRunCandidate {
	id: number;
	itemId: string;
	auto: string | null;
	attempt: number;
	sessionId: string | null;
	tmux: string | null;
}

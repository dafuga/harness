// @harness-uid u_2d4uqig2pk
export interface TrackerNoteAdapterConfig {
	agent: string;
	/** Runs the tracker CLI with these arguments and returns stdout. */
	run: (args: readonly string[]) => Promise<string>;
}

export interface CommentTarget {
	status: string;
	blocked_reason?: string | null;
	runs: { state: string; ended_at: number | null; node?: string; tmux?: string }[];
	notes_log: { at: string; text: string }[];
}

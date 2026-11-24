// @harness-uid u_bl6xl2h4a3
export interface TrackerRunOutputTail {
	lines: string[];
	/** True when bytes, lines or a single line were cut to fit the bounds. */
	truncated: boolean;
	/** Number of secret-looking values replaced with a placeholder. */
	redacted: number;
	capturedAt: number;
	stale: boolean;
}

export type TerminalState = 'text' | 'esc' | 'csi';

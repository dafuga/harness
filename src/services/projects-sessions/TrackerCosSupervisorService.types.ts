// @harness-uid u_tvt5wksz4d
export interface CosSupervisorOptions {
	/** The tmux session the Chief of Staff always lives in. */
	session: string;
	directory: string;
	/** The Claude Remote Control name, which also identifies a copy opened by hand. */
	name: string;
	model: string;
	effort: string;
	/** What a new conversation and a resumed one are told. */
	prompts: Record<CosRestartMode, string>;
	claude: string;
	tmux: string;
	/** A private tmux socket name. Absent means the user's default server. */
	socket?: string;
	home: string;
	stateDirectory: string;
	/** The Tracker item that records each restart. Absent means nothing is recorded. */
	item?: string;
	tracker: string;
	/** How long a missing session must stay missing before it is recreated. */
	settleMs?: number;
	/** How long a new session must survive to count as started. */
	verifyMs?: number;
	now?: () => number;
}

export type CosRestartMode = 'resume' | 'fresh';

export interface CosSupervisorState {
	/** The conversation last seen running. */
	sessionId?: string;
	/** When the latest restart began, and how it started. */
	startedAt?: number;
	mode?: CosRestartMode;
	/** Restarts in a row, each ending soon after the one before. */
	failures: number;
	retryAt: number;
}

export type CosRestartPlan =
	| { action: 'wait' }
	| {
			action: 'start';
			mode: CosRestartMode;
			failures: number;
			retryAt: number;
			alert: boolean;
	  };

export interface CosObservation {
	/** A coding agent is running inside the tmux session. */
	alive: boolean;
	/** The conversation the running Claude process reports. */
	sessionId?: string;
	/** The same Chief of Staff running somewhere other than its tmux session. */
	elsewhere: number[];
}

export interface CosTickReport {
	status: 'paused' | 'alive' | 'elsewhere' | 'waiting' | 'restarted' | 'failed';
	mode?: CosRestartMode;
	sessionId?: string;
	pids?: number[];
}

export interface CosConfig {
	provider: 'claude' | 'agy' | 'codex';
	model: string;
	effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
	node: string;
}

export interface CosLaunch {
	strategy: 'claude-tmux' | 'agy-stream';
	config: CosConfig;
	prompt: string;
	resume?: string;
}

export interface CosSession {
	id: string;
	config: CosConfig;
}

/** One role across all computers. The lease must also fence scheduled recovery. */
export interface CosLifecycle {
	/** Reject competing owners. Return the lease release operation. */
	acquire(): () => void;
	/** Return every running chief, including other providers and nodes, or throw if uncertain. */
	snapshot(): { cos?: CosConfig; active: CosSession[] };
	/** System prompt, CLAUDE.md, HANDOFF.md and chief-of-staff skill, read anew each time. */
	context(): { system: string; instructions: string; handoff: string; skill: string };
	stop(id: string): Promise<void>;
	/** Settle only when observable or definitively failed. Never schedule a delayed launch. */
	start(plan: CosLaunch): Promise<string>;
	/** Atomic replacement. A rejected write leaves the previous config intact. */
	commit(cos: CosConfig): void;
}

export type CosControl = 'status' | 'set' | 'restart' | 'handoff' | 'reset';

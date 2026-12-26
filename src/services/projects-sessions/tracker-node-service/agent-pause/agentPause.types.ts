// @harness-uid u_gvqtr5mdwv
import type { TrackerTmuxPane } from '../../../../adapters/projects-sessions/TrackerTmuxAdapter.types';
import type { TrackerSpokeStore } from '../../TrackerSpokeSyncService.types';
import type { TrackerAgentControlOptions } from '../trackerAgentControl.types';

export type AgentCli = 'claude' | 'codex';

export interface AgentRun {
	id: number;
	itemId: string;
	startedAt: number;
	tmux: string;
	token: string;
	cli: AgentCli;
}

export interface AgentProcess {
	pid: number;
	ppid: number;
	/** Its controlling terminal, as `ps` names it. */
	tty: string;
	args: string;
}

/** What this computer can observe and do. Undefined always means it could not be determined. */
export interface AgentPauseHost {
	pane(run: AgentRun, signal: AbortSignal): Promise<TrackerTmuxPane | 'gone' | undefined>;
	processes(signal: AbortSignal): Promise<readonly AgentProcess[] | undefined>;
	/** The newest lines of this run's own conversation record. */
	transcript(
		run: AgentRun,
		pane: TrackerTmuxPane,
		signal: AbortSignal
	): Promise<string[] | undefined>;
	/** Live deploy and merge marks, and the brief the run was started with. */
	attempt(run: AgentRun): { marks: readonly number[]; brief: string } | undefined;
	interrupt(target: TrackerTmuxPane, run: AgentRun, signal: AbortSignal): Promise<boolean>;
	send(
		target: TrackerTmuxPane,
		run: AgentRun,
		message: string,
		signal: AbortSignal
	): Promise<unknown>;
	now(): number;
	sleep(milliseconds: number, signal: AbortSignal): Promise<void>;
}

export interface AgentStep {
	/** `boundary` is the moment a tool result arrived and no next step has begun. */
	state: 'boundary' | 'ended' | 'tool-running' | 'generating';
	at: number;
	/** Changes whenever the conversation record gains a step. */
	stamp: string;
}

export type AgentInspection =
	| { kind: 'refused'; reason: string }
	| { kind: 'gone' }
	| { kind: 'wait'; why: string }
	| { kind: 'ready'; step: AgentStep; target: TrackerTmuxPane };

export interface TranscriptBlock {
	type?: string;
	id?: string;
	tool_use_id?: string;
	text?: string;
}
export interface TranscriptLine {
	type?: string;
	uuid?: string;
	timestamp?: string;
	isSidechain?: boolean;
	isMeta?: boolean;
	message?: { stop_reason?: string; content?: string | TranscriptBlock[] };
	payload?: { type?: string; role?: string; call_id?: string };
}

export type PauseStore = Pick<TrackerSpokeStore, 'getMeta' | 'writeMeta'>;

export interface PauseMark {
	itemId: string;
	startedAt: number;
	tmux: string;
	token: string;
	phase: 'pausing' | 'paused';
	at: number;
	paneKey?: string;
	/** The newest step when the agent was seen standing still. */
	stamp?: string;
}

export interface AgentPauseOptions extends AgentMergeOwner {
	store: PauseStore;
	runs: TrackerAgentControlOptions['runs'];
	host: AgentPauseHost;
	note(itemId: string, text: string): void;
	/** How long the current step may take to finish. */
	limit?: number;
}

export interface AgentPauseHostConfig {
	node: string;
	tmux: string;
	stateDirectory: string;
	roots: readonly string[];
}

export interface AgentMergeOwner {
	/** True when the Tracker records this run as the owner of a merge. */
	mergeOwner(run: AgentRun, brief: string): boolean;
}

export type AgentInspector = { host: AgentPauseHost } & AgentMergeOwner;

export type AgentTransition = NonNullable<TrackerAgentControlOptions['transition']>;
export type AgentReady = Extract<AgentInspection, { kind: 'ready' }>;

// @harness-uid u_gvqtr5mdwv
import { inspectAgent } from './agentPauseInspect';
import { launchedRun } from './agentPauseRun';
import { markPausedRun, pausedRuns } from './pausedRuns';
import { resumeAgent } from './agentResume';
import type {
	AgentPauseOptions,
	AgentReady,
	AgentRun,
	AgentTransition,
	PauseMark
} from './agentPause.types';

/** The computer side of pause and resume. A refusal is a note on the item and no new state. */
export function agentPauseTransition(options: AgentPauseOptions): AgentTransition {
	return async (command, target, signal) => {
		const run = launchedRun(options.runs, target);
		if ('refusal' in run) {
			options.note(target.itemId, `${command.action} refused: ${run.refusal}`);
			return undefined;
		}
		return command.action === 'pause'
			? pauseAgent(options, run, signal)
			: resumeAgent(options, run, signal);
	};
}

async function pauseAgent(options: AgentPauseOptions, run: AgentRun, signal: AbortSignal) {
	const { store, host, note } = options;
	if (pausedRuns(store)[run.id]) {
		note(run.itemId, 'pause refused: the run is already paused');
		return undefined;
	}
	const { itemId, startedAt, tmux, token } = run;
	const mark = { itemId, startedAt, tmux, token, at: host.now() };
	// Marked before the wait, so no watcher types into the session while it is being paused.
	markPausedRun(store, run.id, { ...mark, phase: 'pausing' });
	let still: Pick<PauseMark, 'paneKey' | 'stamp'> | undefined;
	try {
		const stopped = await stopBetweenSteps(options, run, signal);
		if (typeof stopped === 'string') note(itemId, stopped);
		else still = { paneKey: stopped.target.pane.key, stamp: stopped.step.stamp };
	} finally {
		const paused = still ? ({ ...mark, ...still, phase: 'paused' } as const) : undefined;
		markPausedRun(store, run.id, paused);
	}
	if (!still) return undefined;
	note(itemId, `paused run #${run.id}`);
	return 'paused' as const;
}

/** The pane standing still, or the note that says why it was not paused. */
async function stopBetweenSteps(
	options: AgentPauseOptions,
	run: AgentRun,
	signal: AbortSignal
): Promise<AgentReady | string> {
	const { host, limit = 90_000 } = options;
	const deadline = host.now() + limit;
	let why = 'the current step has not finished';
	while (host.now() <= deadline) {
		signal.throwIfAborted();
		const first = await inspectAgent(options, run, signal);
		// Look at everything again right before interrupting.
		const seen = first.kind === 'ready' ? await inspectAgent(options, run, signal) : first;
		if (seen.kind === 'gone') return 'pause refused: the session is gone';
		if (seen.kind === 'refused') return `pause refused: ${seen.reason}`;
		if (seen.kind === 'wait') why = seen.why;
		else if (first.kind === 'ready' && first.step.stamp === seen.step.stamp) {
			if (seen.step.state === 'ended') return seen;
			return interruptOnce(options, run, { seen, signal });
		}
		await host.sleep(250, signal);
	}
	return `failed: still busy (${why}); nothing was interrupted`;
}

async function interruptOnce(
	options: AgentPauseOptions,
	run: AgentRun,
	{ seen, signal }: { seen: AgentReady; signal: AbortSignal }
): Promise<AgentReady | string> {
	const { host } = options;
	if (!(await host.interrupt(seen.target, run, signal)))
		return 'pause failed: the interrupt did not reach the session';
	let still: string | undefined;
	for (let poll = 0; poll < 15; poll++) {
		await host.sleep(1_000, signal);
		const now = await inspectAgent(options, run, signal);
		if (now.kind === 'gone') break;
		const ended = now.kind === 'ready' && now.step.state === 'ended' ? now : undefined;
		if (ended && ended.step.stamp === still) return ended;
		still = ended?.step.stamp;
	}
	return 'pause failed: interrupted once, but the agent was not seen standing still';
}

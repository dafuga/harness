// @harness-uid u_gvqtr5mdwv
import type { TrackerTmuxPane } from '../../../../adapters/projects-sessions/TrackerTmuxAdapter.types';
import { WatchdogPaneService } from '../../WatchdogPaneService';
import { agentStepState } from './agentStepState';
import { markPausedRun, pausedRuns, restartStallClock } from './pausedRuns';
import type { AgentPauseOptions, AgentRun, PauseMark } from './agentPause.types';

/** The only text a resume ever types. Nothing from the request reaches the session. */
export const resumeMessage = 'The owner resumed this session. Continue your current task.';
const panes = new WatchdogPaneService();

export async function resumeAgent(
	options: AgentPauseOptions,
	run: AgentRun,
	signal: AbortSignal
): Promise<'running' | undefined> {
	const { store, host, note } = options;
	const failure = await sendResume(options, run, signal);
	if (failure) {
		note(run.itemId, `resume failed: ${failure}`);
		return undefined;
	}
	markPausedRun(store, run.id);
	restartStallClock(store, run.id, host.now());
	note(run.itemId, `resumed run #${run.id}`);
	return 'running';
}

function samePause(mark: PauseMark | undefined, run: AgentRun): mark is PauseMark {
	return (
		mark?.phase === 'paused' &&
		mark.itemId === run.itemId &&
		mark.startedAt === run.startedAt &&
		mark.token === run.token
	);
}

async function sendResume(
	{ store, host }: AgentPauseOptions,
	run: AgentRun,
	signal: AbortSignal
): Promise<string | undefined> {
	const mark = pausedRuns(store)[run.id];
	if (!samePause(mark, run)) return 'this run was not paused from here';
	const target = await host.pane(run, signal);
	if (target === 'gone') return 'the session is gone; nothing new was started';
	if (!target || target.pane.key !== mark.paneKey) return 'the paused session was not found';
	if (panes.idlePrompt(target.pane) !== run.cli) return 'the session is not at an empty prompt';
	const before = await stampOf(host, run, { target, signal });
	if (!before) return 'the conversation record of this run was not found';
	await host.send(target, run, resumeMessage, signal);
	for (let poll = 0; poll < 30; poll++) {
		await host.sleep(1_000, signal);
		if (await worksAgain(host, run, { before: before.stamp, signal })) return undefined;
	}
	return 'the agent was not seen working again';
}

async function stampOf(
	host: AgentPauseOptions['host'],
	run: AgentRun,
	{ target, signal }: { target: TrackerTmuxPane; signal: AbortSignal }
) {
	const lines = await host.transcript(run, target, signal);
	return lines && agentStepState(run.cli, lines);
}

async function worksAgain(
	host: AgentPauseOptions['host'],
	run: AgentRun,
	{ before, signal }: { before: string; signal: AbortSignal }
) {
	const target = await host.pane(run, signal);
	if (!target || target === 'gone') return false;
	const step = await stampOf(host, run, { target, signal });
	if (!step || step.stamp === before) return false;
	// A new record with an idle prompt and no answer is only the typed sentence.
	return step.state !== 'generating' || panes.idlePrompt(target.pane) === null;
}

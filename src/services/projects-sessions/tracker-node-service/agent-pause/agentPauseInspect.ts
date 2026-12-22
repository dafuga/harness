// @harness-uid u_gvqtr5mdwv
import type { TrackerTmuxPane } from '../../../../adapters/projects-sessions/TrackerTmuxAdapter.types';
import { trackerClaudeSessionId } from '../../../../utils/projects-sessions/trackerClaudeSessionId';
import { WatchdogPaneService } from '../../WatchdogPaneService';
import {
	claudeComposer,
	codexComposer,
	paneControls,
	promptHasDraft
} from '../../watchdog-pane-service/codexPaneComposer';
import { paneBackgroundWork } from '../../watchdog-pane-service/paneBackgroundWork';
import { lastWakeupAt } from '../../tracker-native-runtime-service/trackerWakeupRecord';
import { agentProcesses } from './agentProcesses';
import { agentStepState } from './agentStepState';
import type {
	AgentInspection,
	AgentInspector,
	AgentPauseHost,
	AgentRun,
	AgentStep
} from './agentPause.types';

/** How old a tool result may be and still be the gap before the next step. */
export const boundaryAge = 2_000;
const panes = new WatchdogPaneService();

const refused = (reason: string): AgentInspection => ({ kind: 'refused', reason });
const wait = (why: string): AgentInspection => ({ kind: 'wait', why });

/** One look at a run: may it be interrupted right now, must it wait, or is it refused. */
export async function inspectAgent(
	options: AgentInspector,
	run: AgentRun,
	signal: AbortSignal
): Promise<AgentInspection> {
	const { host } = options;
	const target = await host.pane(run, signal);
	if (target === 'gone') return { kind: 'gone' };
	if (!target) return refused('the session recorded for this run could not be confirmed');
	const refusal = launchRefusal(options, run, target);
	if (refusal) return refused(refusal);
	// A repainting screen cannot be captured whole: look again, and give up at the time limit.
	if (target.pane.screen === null) return wait('the session screen could not be read');
	const work = await processesOf(host, run, target, signal);
	if (!work) return refused('the processes of the session could not be determined');
	if (work.shipping) return refused('a git push, merge or deploy command is running');
	const busy = busyReason(target, work.commands);
	if (busy) return wait(busy);
	// Read last, so the step is as fresh as it can be when the caller acts on it.
	const lines = await host.transcript(run, target, signal);
	if (!lines) return refused('the conversation record of this run was not found');
	if (wakeupPending(lines, host.now())) return wait('the agent has scheduled its own wakeup');
	return judgeStep(host, run, { target, step: agentStepState(run.cli, lines) });
}

/** What the screen and the launch record alone already refuse. */
function launchRefusal(
	{ host, mergeOwner }: AgentInspector,
	run: AgentRun,
	{ pane }: TrackerTmuxPane
): string | undefined {
	if (!pane.live) return 'the agent in the session has exited';
	const attempt = host.attempt(run);
	if (!attempt) return 'the launch record of this run could not be read';
	if (attempt.marks.length) return 'the run is deploying or merging';
	return mergeOwner(run, attempt.brief) ? 'the run is the named merge owner' : undefined;
}

function busyReason({ pane }: TrackerTmuxPane, commands: boolean): string | undefined {
	if (commands) return 'a command is still running';
	return paneBackgroundWork(pane) ? 'background work is running' : undefined;
}

/** A session that will wake itself does not stand still. */
function wakeupPending(lines: readonly string[], now: number): boolean {
	const due = lastWakeupAt(lines);
	return due !== undefined && now < due + 5 * 60_000;
}

async function processesOf(
	host: AgentPauseHost,
	{ cli, token }: AgentRun,
	target: TrackerTmuxPane,
	signal: AbortSignal
) {
	const rows = await host.processes(signal);
	const marker = cli === 'claude' ? trackerClaudeSessionId(token) : `${token}/brief.md`;
	return rows && marker ? agentProcesses(rows, target.pid, { cli, marker }) : undefined;
}

function judgeStep(
	host: AgentPauseHost,
	{ cli }: AgentRun,
	{ target, step }: { target: TrackerTmuxPane; step: AgentStep | undefined }
): AgentInspection {
	if (!step) return wait('the current step is not known yet');
	const ready = { kind: 'ready', step, target } as const;
	if (step.state === 'ended')
		return panes.idlePrompt(target.pane) === cli ? ready : wait('the session is not idle yet');
	if (step.state !== 'boundary' || host.now() - step.at > boundaryAge)
		return wait('the current step has not finished');
	return emptyComposer(cli, target) ? ready : wait('the input line is not empty or not readable');
}

/** An Escape may only interrupt: never with a dialog open or text waiting to be sent. */
function emptyComposer(cli: AgentRun['cli'], { pane }: TrackerTmuxPane): boolean {
	const lines = (pane.screen ?? '').split('\n');
	if (cli === 'codex') return codexComposer(lines, pane.y)?.draft === '';
	const plain = lines.map((line) => line.replace(paneControls, ''));
	const line = plain[pane.y] ?? '';
	return claudeComposer(plain, pane.y) && !promptHasDraft(lines[pane.y] ?? '', line);
}

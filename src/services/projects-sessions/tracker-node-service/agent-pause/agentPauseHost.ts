// @harness-uid u_gvqtr5mdwv
import { setTimeout as delay } from 'node:timers/promises';
import { runTrackerHostCommand } from '../../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import { TrackerTmuxAgentPane } from '../../../../adapters/projects-sessions/tracker-tmux-adapter/trackerTmuxAgentPane';
import { findAgentTranscript, readAttempt, tailLines } from './agentPauseFiles';
import type { AgentPauseHost, AgentPauseHostConfig, AgentProcess } from './agentPause.types';

/** The real tmux server, process table and conversation records of this computer. */
export function agentPauseHost(config: AgentPauseHostConfig): AgentPauseHost {
	const { stateDirectory, roots } = config;
	const tmux = new TrackerTmuxAgentPane({ executable: config.tmux, node: config.node });
	const records = new Map<string, string>();
	return {
		pane: (run, signal) => tmux.find(run, signal),
		processes: processTable,
		async transcript(run, { pane }, signal) {
			signal.throwIfAborted();
			// Found once: searching every record on each look would be slow.
			const path = records.get(run.token) ?? (await findAgentTranscript(roots, run, pane.cwd));
			if (path) records.set(run.token, path);
			return path ? tailLines(path) : undefined;
		},
		attempt: (run) => readAttempt(stateDirectory, run),
		interrupt: (target, { token }, signal) => tmux.interrupt(target, token, signal),
		send: (target, { cli }, message, signal) => tmux.send(target, cli, message, signal),
		now: Date.now,
		sleep: (milliseconds, signal) => delay(milliseconds, undefined, { signal })
	};
}

async function processTable(signal: AbortSignal): Promise<AgentProcess[] | undefined> {
	const result = await runTrackerHostCommand(
		'/bin/ps',
		['-Aww', '-o', 'pid=,ppid=,tty=,args='],
		signal,
		{ maxBuffer: 16 * 1024 * 1024 }
	).catch(() => undefined);
	if (result?.code !== 0) return undefined;
	return result.stdout.split('\n').flatMap((line) => {
		const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
		return match
			? [{ pid: Number(match[1]), ppid: Number(match[2]), tty: match[3], args: match[4] }]
			: [];
	});
}

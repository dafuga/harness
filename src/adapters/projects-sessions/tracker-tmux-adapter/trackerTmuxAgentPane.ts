// @harness-uid u_fyf7e7kyi5
import {
	controlledTrackerExecutable,
	runTrackerHostCommand
} from '../tracker-host-process-adapter/trackerHostCommand';
import { TrackerTmuxAdapter } from '../TrackerTmuxAdapter';
import type { TrackerTmuxPane } from '../TrackerTmuxAdapter.types';
import { captureTrackerTmuxPane, listTrackerTmuxPanes } from './trackerTmuxCapture';
import { trackerTmuxSockets } from './trackerTmuxPane';
import { managedTmuxEnvironment, missingTmuxSession } from './trackerTmuxSessionEnv';

/** The one pane of a recorded managed session, proven by the attempt token tmux holds for it. */
export class TrackerTmuxAgentPane {
	private readonly executable: string;
	private readonly sockets: string[];
	private readonly tmux: TrackerTmuxAdapter;

	constructor(config: { executable: string; node: string }) {
		this.executable = controlledTrackerExecutable(config.executable);
		this.sockets = trackerTmuxSockets(config.node);
		this.tmux = new TrackerTmuxAdapter(config);
	}

	/** `gone` means no socket has the session; undefined means it could not be proven. */
	async find(
		{ tmux, token }: { tmux: string; token: string },
		signal: AbortSignal
	): Promise<TrackerTmuxPane | 'gone' | undefined> {
		for (const socket of this.sockets) {
			const owner = await managedTmuxEnvironment(this.executable, socket, tmux, signal);
			if (owner.code === 1 && missingTmuxSession(owner.stderr, tmux)) continue;
			if (owner.stdout.trim() !== `HARNESS_TRACKER_ATTEMPT=${token}`) return undefined;
			return this.captured(socket, tmux, signal);
		}
		return 'gone';
	}

	/** Press Escape once, only while the pane still belongs to this attempt. */
	async interrupt(
		{ id, pid, socket }: TrackerTmuxPane,
		token: string,
		signal: AbortSignal
	): Promise<boolean> {
		const owner = `#{&&:#{==:#{pane_pid},${pid}},#{==:#{HARNESS_TRACKER_ATTEMPT},${token}}}`;
		const keys = `send-keys -t ${id} Escape ; display-message -p tracker-agent-interrupted`;
		const result = await this.command(socket, ['if-shell', '-F', '-t', id, owner, keys], signal);
		return result.code === 0 && result.stdout.trim() === 'tracker-agent-interrupted';
	}

	send(
		{ pane }: TrackerTmuxPane,
		cli: 'claude' | 'codex',
		message: string,
		signal: AbortSignal
	): Promise<boolean> {
		return this.tmux.nudge({ pane, cli, message }, signal);
	}

	private async captured(socket: string, name: string, signal: AbortSignal) {
		const command = (args: string[]) => this.command(socket, args, signal);
		const panes = await listTrackerTmuxPanes([socket], new RegExp(`^${name}$`), (_socket, args) =>
			command(args)
		);
		if (panes.length !== 1 || !panes[0].pane.ready) return undefined;
		return captureTrackerTmuxPane(panes[0], command, true);
	}

	private command(socket: string, args: string[], signal: AbortSignal) {
		return runTrackerHostCommand(this.executable, ['-L', socket, ...args], signal);
	}
}

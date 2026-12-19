// @harness-uid u_fyf7e7kyi5
import type { WatchdogPane } from '../../services/projects-sessions/WatchdogPaneService.types';
import { WatchdogPaneService } from '../../services/projects-sessions/WatchdogPaneService';
import { paneBackgroundWork } from '../../services/projects-sessions/watchdog-pane-service/paneBackgroundWork';
import type {
	TrackerTmuxAdapterConfig,
	TrackerTmuxClose,
	TrackerTmuxNudge,
	TrackerTmuxNudgeResult,
	TrackerTmuxPane
} from './TrackerTmuxAdapter.types';
import {
	controlledTrackerExecutable,
	runTrackerHostCommand
} from './tracker-host-process-adapter/trackerHostCommand';
import {
	matchesTrackerTmuxPane,
	trackerSessionName,
	trackerTmuxKeys,
	trackerTmuxSockets
} from './tracker-tmux-adapter/trackerTmuxPane';

import { geminiComposerIdle } from './tracker-tmux-adapter/trackerGeminiPaneComposer';
import { trackerMessageVisible, trackerPaneDraft } from './tracker-tmux-adapter/trackerPaneMessage';
import {
	captureTrackerTmuxPane,
	listTrackerTmuxPanes,
	trackerTmuxDraftSettled
} from './tracker-tmux-adapter/trackerTmuxCapture';
import { trackerTmuxWindows } from './tracker-tmux-adapter/trackerTmuxWindows';
import {
	closePaneCandidate,
	closePaneNames,
	killUnchangedPane
} from './tracker-tmux-adapter/trackerTmuxClose';
import {
	guardTrackerPaneKeys,
	sendTrackerTmuxNudge
} from './tracker-tmux-adapter/verifyTrackerTmuxSubmission';

const unsafeInput = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const decisions = new WatchdogPaneService();
const shouldReadCwd = (names: RegExp, { pane }: TrackerTmuxPane) =>
	names === trackerSessionName || pane.name === 'cos';

function closableScreen(
	{ cli, force, keepBackground }: TrackerTmuxClose,
	pane: WatchdogPane
): boolean {
	if (keepBackground && (pane.screen === null || paneBackgroundWork(pane))) return false;
	if (cli === 'gemini') return force === true || geminiComposerIdle(pane);
	return force === true || decisions.idlePrompt(pane) === cli;
}

function nudgeCandidate(input: TrackerTmuxNudge, layouts: TrackerTmuxPane[]) {
	const { pane, delivery } = input;
	return layouts.find(({ pane: observed }) => {
		if (observed.name !== pane.name) return false;
		if (!delivery) return matchesTrackerTmuxPane(observed, pane);
		return observed.key === pane.key && observed.createdAt === pane.createdAt;
	});
}

function nudgeAction(input: TrackerTmuxNudge, pane: WatchdogPane) {
	const idle = decisions.deliveryPrompt(pane) === input.cli;
	if (!input.delivery) return idle ? input : 'busy';
	const mode = trackerMessageMode(pane, input, idle);
	if (input.waitForIdle && !idle && mode === 'type') return 'busy';
	if (mode === 'delivered' || mode === 'busy') return mode;
	return { ...input, strictReceipt: !idle, resumeDraft: mode === 'resume' };
}

function trackerMessageMode(
	pane: WatchdogPane,
	{ cli, message, delivery }: TrackerTmuxNudge,
	idle: boolean
) {
	if (trackerMessageVisible(pane, cli, message)) return 'delivered';
	if (
		delivery === 'observe' ||
		!pane.ready ||
		!pane.live ||
		!pane.screen ||
		decisions.startupPrompt(pane)
	)
		return 'busy';
	if (idle) return 'type';
	const draft = trackerPaneDraft(pane, cli, message);
	if (draft === 'ours') return 'resume';
	return draft === 'empty' ? 'type' : 'busy';
}

/** Observe the legacy sockets without opening a tmux server, and send only after a fresh identity check. */
export class TrackerTmuxAdapter {
	private readonly executable: string;
	private readonly sockets: string[];

	constructor(config: TrackerTmuxAdapterConfig) {
		this.executable = controlledTrackerExecutable(config.executable);
		this.sockets = trackerTmuxSockets(config.node);
	}

	async scan(signal: AbortSignal, names: RegExp = trackerSessionName): Promise<WatchdogPane[]> {
		const layouts = await this.layouts(signal, names);
		const captured = [];
		for (const [index, layout] of layouts.entries())
			captured.push(
				index < 100 ? await this.capture(layout, signal, shouldReadCwd(names, layout)) : layout
			);
		return captured.map(({ pane }) => pane);
	}

	async inventory(signal: AbortSignal): Promise<WatchdogPane[]> {
		return (await this.layouts(signal, trackerSessionName)).map(({ pane }) => pane);
	}

	/** Read the screen of one inventoried pane; it stays null if the pane changed or is unreadable. */
	async captured(pane: WatchdogPane, signal: AbortSignal): Promise<WatchdogPane> {
		const layout = (await this.layouts(signal, trackerSessionName)).find(
			({ pane: current }) => current.key === pane.key && current.name === pane.name
		);
		return layout ? (await this.capture(layout, signal)).pane : pane;
	}

	windows(signal: AbortSignal) {
		return trackerTmuxWindows(this.sockets, (socket, args) => this.command(socket, args, signal));
	}

	async nudge(input: TrackerTmuxNudge, signal: AbortSignal): Promise<boolean> {
		return (await this.submitNudge(input, signal)) === 'delivered';
	}

	async submitNudge(input: TrackerTmuxNudge, signal: AbortSignal): Promise<TrackerTmuxNudgeResult> {
		const { pane, message } = input;
		if (!message || message.length > 5000 || unsafeInput.test(message)) return 'busy';
		const names = input.names ?? (pane.name === 'cos' ? /^cos$/ : trackerSessionName);
		const candidate = nudgeCandidate(input, await this.layouts(signal, names));
		if (!candidate) return 'busy';
		const observed = await this.capture(candidate, signal);
		const action = nudgeAction(input, observed.pane);
		if (typeof action === 'string') return action;
		return sendTrackerTmuxNudge(
			action,
			observed,
			{
				command: (args) => this.command(observed.socket, args, signal),
				capture: async () => {
					const current = (await this.layouts(signal, names)).find(
						(entry) =>
							entry.pane.key === pane.key &&
							entry.pane.name === pane.name &&
							entry.pane.ready &&
							entry.pane.currentCommand === observed.pane.currentCommand
					);
					return current && this.capture(current, signal);
				}
			},
			signal
		);
	}

	/** Close an unattended owned run only while the same single pane is idle or abandoned. */
	async closeIdle(input: TrackerTmuxClose, signal: AbortSignal): Promise<boolean> {
		const names = closePaneNames(input);
		if (!names) return false;
		const candidate = closePaneCandidate(input, await this.layouts(signal, names));
		if (!candidate) return false;
		const observed = await this.capture(candidate, signal);
		if (!closableScreen(input, observed.pane)) return false;
		return killUnchangedPane(observed, input, (args) =>
			this.command(observed.socket, args, signal)
		);
	}

	/** Recover one detached, unchanged Codex draft without typing any text. */
	async recoverIdleDraft(pane: WatchdogPane, signal: AbortSignal): Promise<boolean> {
		const layout = (await this.layouts(signal, trackerSessionName)).find(
			({ pane: current }) => current.name === pane.name && matchesTrackerTmuxPane(current, pane)
		);
		if (!layout || layout.pane.attached) return false;
		const current = await this.capture(layout, signal);
		if (current.pane.screen !== pane.screen || !decisions.hasIdleCodexDraft(current.pane))
			return false;
		const command = (args: string[]) => this.command(current.socket, args, signal);
		if (
			!(await guardTrackerPaneKeys(current.id, current.raw, trackerTmuxKeys(current.id), command))
		)
			return false;
		return trackerTmuxDraftSettled(current, command, signal);
	}

	private layouts(signal: AbortSignal, names: RegExp): Promise<TrackerTmuxPane[]> {
		return listTrackerTmuxPanes(this.sockets, names, (socket, args) =>
			this.command(socket, args, signal)
		);
	}

	private capture(layout: TrackerTmuxPane, signal: AbortSignal, withCwd = false) {
		return captureTrackerTmuxPane(
			layout,
			(args) => this.command(layout.socket, args, signal),
			withCwd
		);
	}

	private command(socket: string, args: string[], signal: AbortSignal) {
		return runTrackerHostCommand(this.executable, ['-L', socket, ...args], signal);
	}
}

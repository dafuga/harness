// @harness-uid u_fyf7e7kyi5
import { setTimeout as delay } from 'node:timers/promises';
import { TrackerHostProcessError } from '../tracker-host-process-adapter/TrackerHostProcessError';
import { codexComposer } from '../../../services/projects-sessions/watchdog-pane-service/codexPaneComposer';
import type { TrackerTmuxPane } from '../TrackerTmuxAdapter.types';
import { trackerPaneFormat, trackerSessionName, trackerTmuxPane } from './trackerTmuxPane';
import { codexAccepted, trackerTmuxCwd } from './verifyTrackerTmuxSubmission';

type PaneCommand = (args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>;
const noServer =
	/^(?:no server running on |no sessions|error connecting to .+ \(No such file or directory\))/i;

export async function listTrackerTmuxPanes(
	sockets: readonly string[],
	names: RegExp,
	command: (socket: string, args: string[]) => ReturnType<PaneCommand>
): Promise<TrackerTmuxPane[]> {
	const layouts = [];
	for (const [index, socket] of sockets.entries()) {
		const result = await command(socket, ['list-panes', '-a', '-F', trackerPaneFormat]);
		if (result.code !== 0 && noServer.test(result.stderr)) continue;
		if (result.code !== 0) throw new TrackerHostProcessError('Tracker tmux pane inventory failed');
		for (const raw of result.stdout.trimEnd().split('\n')) {
			const layout = trackerTmuxPane(raw, { socket, primarySocket: index === 0, names });
			if (layout) layouts.push(layout);
		}
	}
	return layouts;
}

export async function captureTrackerTmuxPane(
	layout: TrackerTmuxPane,
	command: PaneCommand,
	withCwd: boolean
): Promise<TrackerTmuxPane> {
	const { id, raw, pane } = layout;
	if (!pane.readable) return layout;
	const screen = await command(['capture-pane', '-ep', '-t', id]);
	if (screen.code !== 0 || screen.stdout.length > 64_000) return layout;
	if ((await currentLayout(id, command)) !== raw) return layout;
	const cwd = withCwd ? await trackerTmuxCwd(id, command) : undefined;
	return { ...layout, pane: { ...pane, screen: screen.stdout, cwd } };
}

export async function trackerTmuxDraftSettled(
	{ id, socket, pane }: TrackerTmuxPane,
	command: PaneCommand,
	signal: AbortSignal
): Promise<boolean> {
	await delay(500, undefined, { signal });
	const raw = await currentLayout(id, command);
	if (raw === undefined) return false;
	const current = trackerTmuxPane(raw, {
		socket,
		primarySocket: pane.runnerSocket,
		names: trackerSessionName
	});
	if (current?.pane.key !== pane.key || current.pane.name !== pane.name) return false;
	const captured = (await captureTrackerTmuxPane(current, command, false)).pane;
	const text = codexComposer(captured.screen?.split('\n') ?? [], captured.y)?.draft;
	return codexAccepted(captured, text, true);
}

async function currentLayout(id: string, command: PaneCommand) {
	const result = await command(['display-message', '-p', '-t', id, trackerPaneFormat]);
	return result.code === 0 ? result.stdout.trimEnd() : undefined;
}

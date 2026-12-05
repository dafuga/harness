// @harness-uid u_fyf7e7kyi5
import { TrackerHostProcessError } from '../tracker-host-process-adapter/TrackerHostProcessError';
import type { TrackerTmuxPane } from '../TrackerTmuxAdapter.types';
import { trackerPaneFormat, trackerTmuxPane } from './trackerTmuxPane';
import { trackerTmuxCwd } from './verifyTrackerTmuxSubmission';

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

async function currentLayout(id: string, command: PaneCommand) {
	const result = await command(['display-message', '-p', '-t', id, trackerPaneFormat]);
	return result.code === 0 ? result.stdout.trimEnd() : undefined;
}

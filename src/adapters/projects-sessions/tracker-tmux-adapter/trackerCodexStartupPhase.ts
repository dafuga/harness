// @harness-uid u_fyf7e7kyi5
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import { WatchdogPaneService } from '../../../services/projects-sessions/WatchdogPaneService';
import {
	codexComposer,
	codexWorking,
	paneControls
} from '../../../services/projects-sessions/watchdog-pane-service/codexPaneComposer';
import type { ProviderStartupFailure } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type { TrackerClaudeStartupProbe } from './trackerClaudeStartupPhase.types';
import type { TrackerManagedReceipt } from './trackerManagedHostLauncher.types';

const panes = new WatchdogPaneService();
const startupMilliseconds = 120_000;

export async function managedCodexStartupPhase(
	{ tmux, socket, live }: TrackerClaudeStartupProbe,
	receipt: TrackerManagedReceipt,
	signal: AbortSignal
): Promise<'ready' | ProviderStartupFailure | undefined> {
	if (!live) return 'codex-not-ready';
	const capture = await runTrackerHostCommand(
		tmux,
		['-L', socket, 'capture-pane', '-ep', '-t', `=${receipt.tmux}:`],
		signal
	);
	const phase = capture.code === 0 ? codexScreenPhase(capture.stdout) : undefined;
	const expired = Date.now() - receipt.issuedAt >= startupMilliseconds;
	return phase ?? (expired ? 'codex-not-ready' : undefined);
}

function codexScreenPhase(screen: string): 'ready' | 'codex-startup-prompt' | undefined {
	const prompt = panes.startupPrompt({
		live: true,
		readable: true,
		screen,
		ready: true,
		attached: false
	});
	if (prompt?.cli === 'codex') return 'codex-startup-prompt';
	const lines = screen.split('\n');
	for (let row = lines.length - 1; row > 0; row--) {
		if (/^›(?:\s|$)/u.test(lines[row].replace(paneControls, '')) && codexComposer(lines, row))
			return 'ready';
	}
	return codexWorking.test(screen.replace(paneControls, '')) ? 'ready' : undefined;
}

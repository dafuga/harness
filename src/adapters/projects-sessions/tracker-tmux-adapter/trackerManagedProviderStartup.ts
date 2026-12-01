// @harness-uid u_fyf7e7kyi5
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerClaudeStartupProbe } from './trackerClaudeStartupPhase.types';
import type { TrackerManagedReceipt } from './trackerManagedHostLauncher.types';
import { confirmGeminiOwnedWorktreeTrust, isGeminiTrustDialog } from './trackerClaudeTrust';
import { managedClaudeStartupPhase } from './trackerClaudeStartupPhase';
import { managedCodexStartupPhase } from './trackerCodexStartupPhase';
import { geminiComposerVisible } from './trackerGeminiPaneComposer';

const startupMilliseconds = 120_000;

export function managedProviderStartup(receipt: TrackerManagedReceipt) {
	if (receipt.checkGeminiStartup) return { provider: 'gemini', probe: managedGeminiStartupPhase };
	if (receipt.checkCodexStartup) return { provider: 'codex', probe: managedCodexStartupPhase };
	return { provider: 'claude', probe: managedClaudeStartupPhase };
}

async function managedGeminiStartupPhase(
	probe: TrackerClaudeStartupProbe,
	receipt: TrackerManagedReceipt,
	signal: AbortSignal
): Promise<'ready' | 'gemini-not-ready' | 'gemini-workspace-trust' | undefined> {
	if (!probe.live) return 'gemini-not-ready';
	const { tmux, socket, directory } = probe;
	const name = receipt.tmux;
	const capture = await runTrackerHostCommand(
		tmux,
		['-L', socket, 'capture-pane', '-p', '-t', `=${name}:`],
		signal
	);
	const expired = Date.now() - receipt.issuedAt >= startupMilliseconds;
	const screen = capture.code === 0 ? capture.stdout : '';
	if (geminiComposerVisible(screen)) return 'ready';
	if (!isGeminiTrustDialog(screen)) return expired ? 'gemini-not-ready' : undefined;
	if (expired) return 'gemini-workspace-trust';
	if (existsSync(join(directory, 'trust-confirmed'))) return undefined;
	const sent = await confirmGeminiOwnedWorktreeTrust(
		{ ...probe, name, token: receipt.token },
		screen,
		signal
	);
	return sent ? undefined : 'gemini-workspace-trust';
}

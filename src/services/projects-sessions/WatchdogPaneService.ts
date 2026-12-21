// @harness-uid u_dakcgp2ade
import type {
	StartupDialog,
	WatchdogCli,
	WatchdogItem,
	WatchdogNote,
	WatchdogPane,
	WatchdogRun
} from './WatchdogPaneService.types';
import {
	busyPane,
	claudeComposer,
	codexComposer,
	paneControls,
	promptHasDraft
} from './watchdog-pane-service/codexPaneComposer';
import { codexStartupMenus } from './watchdog-pane-service/codexStartupMenus';
import { geminiPaneComposer } from './watchdog-pane-service/geminiPaneComposer';

const manualName =
	/^(?:(?:auto|cos)-([a-z0-9]{6,10})|([a-z0-9]{6})(?:-[a-z0-9][a-z0-9_-]{0,63})?)$/;
export const trackerWatchdogSessionName =
	/^(?:auto-[a-z0-9]{6,10}(?:-r[0-9]+)?|cos-[a-z0-9]{6,10}|[a-z0-9]{6}(?:-[a-z0-9][a-z0-9_-]{0,63})?)$/;

export function watchdogManualPrefix(name: string): string | undefined {
	const match = manualName.exec(name);
	return match?.[1] ?? match?.[2];
}
const alertMenus = [
	...codexStartupMenus,
	{
		cli: 'codex',
		kind: 'sign-in',
		patterns: [/Choose how you want to use Codex\./, /Press enter to continue$/i]
	},
	{
		cli: 'claude',
		kind: 'sign-in',
		patterns: [/^\s*Select login method:/m, /Claude account with subscription|Anthropic Console/i]
	},
	{
		cli: 'claude',
		kind: 'API key confirmation',
		patterns: [
			/^\s*Detected a custom API key in your environment\s*$/m,
			/^\s*Do you want to use this API key\?/m,
			/Enter to confirm\s*·\s*Esc to cancel$/i
		]
	},
	{
		cli: 'claude',
		kind: 'permission mode confirmation',
		patterns: [
			/^\s*In Bypass Permissions mode, Claude Code will not ask for your approval\b/im,
			/Yes, I accept/i,
			/No, exit/i
		]
	},
	{
		cli: 'codex',
		kind: 'hook trust',
		patterns: [/Review hooks/i, /Trust all and continue/i, /Continue without trusting/i]
	},
	{
		cli: 'claude',
		kind: 'settings error',
		patterns: [/^\s*Settings Error\b/im, /(?:Continue without|Exit to fix)/i]
	}
] as const;

function folderTrustDialog(screen: string, mayConfirm: boolean): StartupDialog | null {
	if (
		/^\s*Folder access\s*$/m.test(screen) &&
		/^\s*Trust this folder\?/m.test(screen) &&
		/enter continue\s*·\s*esc back$/i.test(screen)
	) {
		const selected =
			/^\s*›\s+1\. Trust and continue\s*\n\s*2\. Back to Agent Command Center\s*$/mu.test(screen);
		return { cli: 'codex', kind: 'folder trust', confirmable: mayConfirm && selected };
	}
	if (
		/^\s*Accessing workspace:\s*$/m.test(screen) &&
		/^\s*Quick safety check:/m.test(screen) &&
		/Enter to confirm\s*·\s*Esc to cancel$/i.test(screen)
	) {
		const selected = /^\s*❯\s+No, exit\s*\n\s*Yes, I trust this folder\s*$/mu.test(screen);
		return { cli: 'claude', kind: 'folder trust', confirmable: mayConfirm && selected };
	}
	return null;
}

function readyScreen(pane: WatchdogPane): string | null {
	return pane.ready && pane.readable && pane.live ? pane.screen : null;
}

function starterCursor(x: number, y: number): boolean {
	return x === 2 && Number.isInteger(y) && y >= 1;
}

function idleClaudeComposer(lines: string[], plain: string[], y: number): boolean {
	return claudeComposer(plain, y) && !promptHasDraft(lines[y] ?? '', plain[y] ?? '');
}

export class WatchdogPaneService {
	/** Undefined means the capture was unavailable. Null means no startup dialog was present. */
	startupPrompt(
		pane: Pick<WatchdogPane, 'live' | 'readable' | 'screen' | 'ready' | 'attached' | 'cwd'>
	): StartupDialog | null | undefined {
		if (!pane.live || !pane.readable || pane.screen === null) return undefined;
		const visible = pane.screen.replace(paneControls, '').trim();
		// A startup menu copied into the transcript above a composer is inert.
		if (
			/^\s*[›❯](?:\s|$).*\n\s*\n\s*(?:\? for shortcuts|[\w.-]+(?: [\w-]+)? · (?:~\/|\/))/mu.test(
				visible
			)
		)
			return null;
		const trust = folderTrustDialog(visible, pane.ready && !pane.attached && Boolean(pane.cwd));
		if (trust) return trust;
		const menu = alertMenus.find(({ patterns }) =>
			patterns.every((pattern) => pattern.test(visible))
		);
		return menu ? { cli: menu.cli, kind: menu.kind, confirmable: false } : null;
	}

	idlePrompt(pane: WatchdogPane): WatchdogCli | null {
		const { x, y } = pane;
		const screen = readyScreen(pane);
		if (screen === null || !starterCursor(x, y) || this.startupPrompt(pane)) return null;
		const lines = screen.split('\n');
		const plain = lines.map((line) => line.replace(paneControls, ''));
		if (busyPane.test(plain.slice(Math.max(0, y - 5)).join('\n'))) return null;
		const codex = codexComposer(lines, y);
		if (codex?.row === y && !codex.draft) return 'codex';
		return idleClaudeComposer(lines, plain, y) ? 'claude' : null;
	}

	hasIdleCodexDraft(pane: WatchdogPane): boolean {
		const screen = readyScreen(pane);
		if (screen === null || this.startupPrompt(pane)) return false;
		const lines = screen.split('\n');
		const composer = codexComposer(lines, pane.y);
		return Boolean(
			composer?.draft &&
			!busyPane.test(
				lines
					.slice(Math.max(0, composer.row - 5), composer.row)
					.join('\n')
					.replace(paneControls, '')
			)
		);
	}

	deliveryPrompt(pane: WatchdogPane): WatchdogCli | 'gemini' | null {
		return geminiPaneComposer(pane, paneControls, busyPane) ?? this.idlePrompt(pane);
	}

	isManual(pane: WatchdogPane): boolean {
		return watchdogManualPrefix(pane.name) !== undefined;
	}

	manualItem(pane: WatchdogPane, items: readonly WatchdogItem[]): WatchdogItem | undefined {
		const id = watchdogManualPrefix(pane.name);
		if (!id) return undefined;
		const matching = items.filter((item) => !item.deleted && item.id.startsWith(id));
		return (
			matching.find((item) => item.id === id) ?? (matching.length === 1 ? matching[0] : undefined)
		);
	}

	isStopped(
		pane: WatchdogPane,
		notes: readonly WatchdogNote[],
		host: string,
		cli: WatchdogCli | null
	): boolean {
		if (!this.isManual(pane)) return false;
		const local = notes.filter((note) => note.node === host);
		const stop = local.filter((note) => /^stopped:.*\bresume from\b/is.test(note.text)).at(-1);
		if (!stop || stop.at < (pane.contextSince ?? pane.createdAt)) return false;
		if (stop.at > pane.activity) return Boolean(cli);
		const legacyNudge = local.some(
			(note) =>
				/^watchdog nudge [12]\/2 sent /.test(note.text) &&
				note.text.includes(` sent to ${pane.name} on ${host}`) &&
				note.at >= pane.activity &&
				note.at < pane.activity + 1000
		);
		return legacyNudge && (cli !== null || this.blankCodexComposer(pane));
	}

	matchesRun(pane: WatchdogPane, run: WatchdogRun): boolean {
		return (
			pane.live &&
			(run.state === 'observed'
				? run.watchPane === pane.key
				: pane.runnerSocket && pane.name === run.tmux)
		);
	}

	private blankCodexComposer(pane: WatchdogPane): boolean {
		const screen = readyScreen(pane);
		if (screen === null || pane.currentCommand !== 'codex' || pane.x !== 2 || pane.y < 1)
			return false;
		const lines = screen.replace(paneControls, '').split('\n');
		return (
			!lines[pane.y]?.trim() &&
			!lines[pane.y + 1]?.trim() &&
			!busyPane.test(lines.slice(Math.max(0, pane.y - 5)).join('\n'))
		);
	}
}

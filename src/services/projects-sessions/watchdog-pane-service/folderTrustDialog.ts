// @harness-uid u_dakcgp2ade
import type { StartupDialog } from '../WatchdogPaneService.types';

/** Recognize Codex, Claude Code, and Antigravity/Gemini folder-trust dialogs. */
export function folderTrustDialog(screen: string, mayConfirm: boolean): StartupDialog | null {
	if (isCodexTrustDialog(screen)) {
		const selected =
			/^\s*›\s+1\. Trust and continue\s*\n\s*2\. Back to Agent Command Center\s*$/mu.test(screen);
		return { cli: 'codex', kind: 'folder trust', confirmable: mayConfirm && selected };
	}
	if (!/^\s*Accessing workspace:\s*$/m.test(screen)) return null;
	if (isClaudeTrustDialog(screen)) {
		const selected = /^\s*❯\s+No, exit\s*\n\s*Yes, I trust this folder\s*$/mu.test(screen);
		return { cli: 'claude', kind: 'folder trust', confirmable: mayConfirm && selected };
	}
	if (/^\s*Do you trust the contents of this project\?/m.test(screen)) {
		const selected = /^\s*[>›]\s+Yes, I trust this folder\s*\n\s+No, exit\s*$/mu.test(screen);
		return { cli: 'gemini', kind: 'folder trust', confirmable: mayConfirm && selected };
	}
	return null;
}

function isCodexTrustDialog(screen: string): boolean {
	return (
		/^\s*Folder access\s*$/m.test(screen) &&
		/^\s*Trust this folder\?/m.test(screen) &&
		/enter continue\s*·\s*esc back$/i.test(screen)
	);
}

function isClaudeTrustDialog(screen: string): boolean {
	return (
		/^\s*Quick safety check:/m.test(screen) && /Enter to confirm\s*·\s*Esc to cancel$/i.test(screen)
	);
}

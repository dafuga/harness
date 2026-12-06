// @harness-uid u_dakcgp2ade
import type { StartupDialog, WatchdogCli } from '../WatchdogPaneService.types';

const trustDialogs: ReadonlyArray<{
	cli: WatchdogCli;
	patterns: readonly RegExp[];
	selected?: RegExp;
}> = [
	{
		cli: 'codex',
		patterns: [
			/^\s*Folder access\s*$/m,
			/^\s*Trust this folder\?/m,
			/enter continue\s*·\s*esc back$/i
		],
		selected: /^\s*›\s+1\. Trust and continue\s*\n\s*2\. Back to Agent Command Center\s*$/mu
	},
	{
		cli: 'claude',
		patterns: [
			/^\s*Accessing workspace:\s*$/m,
			/^\s*Quick safety check:/m,
			/Enter to confirm\s*·\s*Esc to cancel$/i
		],
		selected: /^\s*❯\s+No, exit\s*\n\s*Yes, I trust this folder\s*$/mu
	},
	{
		cli: 'gemini',
		patterns: [
			/^\s*Accessing workspace:\s*$/m,
			/^\s*Do you trust the contents of this project\?/m,
			/\bYes, I trust this folder\b/m,
			/\bNo, exit\b/m
		]
	}
];

export function folderTrustDialog(screen: string, mayConfirm: boolean): StartupDialog | null {
	const match = trustDialogs.find(({ patterns }) => patterns.every((p) => p.test(screen)));
	if (!match) return null;
	const confirmable = Boolean(mayConfirm && match.selected?.test(screen));
	return { cli: match.cli, kind: 'folder trust', confirmable };
}

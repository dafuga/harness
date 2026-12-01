// @harness-uid u_dakcgp2ade
import type { WatchdogPane } from '../WatchdogPaneService.types';

const antigravityHint =
	/^\s*> (?:Accept-edits mode: file edits auto-approved|Auto mode: edits & safe commands auto-approved|Plan mode: research & plan only) \(shift\+tab to cycle\)\s*$/u;

const geminiBox = /^╭─{8,}╮ *\n│ > +Type your message or @path\/to\/file +│ *\n╰─{8,}╯ *$/u;

/** Recognize only the idle placeholder, with the cursor still at the start of the input. */
export function geminiPaneComposer(
	pane: Pick<WatchdogPane, 'x' | 'y' | 'currentCommand'>,
	lines: readonly string[]
): boolean {
	const { x, y, currentCommand } = pane;
	if (currentCommand === 'agy') return x >= 2 && x <= 4 && antigravityHint.test(lines[y] ?? '');
	return (
		(currentCommand === 'gemini' || currentCommand === 'node') &&
		x >= 4 &&
		x <= 6 &&
		geminiBox.test(lines.slice(y - 1, y + 2).join('\n'))
	);
}

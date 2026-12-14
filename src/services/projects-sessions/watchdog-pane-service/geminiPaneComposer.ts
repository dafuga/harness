// @harness-uid u_dakcgp2ade
import type { WatchdogPane } from '../WatchdogPaneService.types';

const rule = /^─{8}/u;
const footer = /^\? for shortcuts\s+.*· Gemini\b/u;

export function geminiPromptPlaceholder(line: string | undefined) {
	return /^> (?:Auto|Plan|Accept Edits) mode:.*\(shift\+tab to cycle\)[ \t]*$/i.test(line ?? '');
}

export function geminiPaneComposer(
	pane: WatchdogPane,
	controls: RegExp,
	busy: RegExp
): 'gemini' | null {
	const { x, y, ready, readable, live, screen } = pane;
	if (x !== 2 || !ready || !readable || !live || !screen) return null;
	const lines = screen.replace(controls, '').split('\n');
	if (!visibleGeminiComposer(lines, y)) return null;
	return busy.test(lines.slice(Math.max(0, y - 5)).join('\n')) ? null : 'gemini';
}

function visibleGeminiComposer(lines: string[], y: number) {
	return (
		geminiPromptPlaceholder(lines[y]) &&
		rule.test(lines[y - 1] ?? '') &&
		rule.test(lines[y + 1] ?? '') &&
		footer.test(lines[y + 2] ?? '')
	);
}

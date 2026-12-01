// @harness-uid u_fyf7e7kyi5
import { paneControls } from '../../../services/projects-sessions/watchdog-pane-service/codexPaneComposer';
import type { WatchdogPane } from '../../../services/projects-sessions/WatchdogPaneService.types';

const divider = /^─{8}/u;
const prompt = /^>(?:\s|$)/u;
const modeHint =
	/^(?:Auto|Accept-edits|Plan|Best-of-N|Default|Bypass(?: permissions)?) mode:.* \(shift\+tab to cycle\)$/i;
const shortcuts = /^.*\bcommands\b.*\(.*\bTab to [^)]+\)$/i;

export function geminiComposerBox(lines: readonly string[], cursor: number) {
	let top = cursor;
	while (top > 0 && !divider.test(lines[top - 1] ?? '')) top--;
	if (!prompt.test(lines[top] ?? '')) return undefined;
	const bottom = lines.findIndex((line, index) => index > cursor && divider.test(line));
	if (bottom < 0) return undefined;
	return { top, bottom };
}

export function geminiDraft({ screen, x, y, currentCommand }: WatchdogPane) {
	if (currentCommand !== 'agy' || !screen) return undefined;
	const lines = screen.replace(paneControls, '').split('\n');
	const box = geminiComposerBox(lines, y);
	if (!box) return undefined;
	const draft = lines.slice(box.top, box.bottom).join('\n').slice(1).trim();
	if (x === 2 && y === box.top && (modeHint.test(draft) || shortcuts.test(draft))) return '';
	return draft;
}

export function geminiComposerVisible(screen: string) {
	const lines = screen.replace(paneControls, '').split('\n');
	return lines.some((line, index) => prompt.test(line) && geminiComposerBox(lines, index));
}

export function geminiComposerIdle(pane: WatchdogPane) {
	if (pane.screen === null || !pane.ready || !pane.live || geminiDraft(pane) !== '') return false;
	const nearby = pane.screen.split('\n').slice(Math.max(0, pane.y - 4));
	return !nearby.some((line) =>
		/^\s*▸\s|\b(?:esc|ctrl\+c) to (?:cancel|interrupt|stop)\b/i.test(line)
	);
}

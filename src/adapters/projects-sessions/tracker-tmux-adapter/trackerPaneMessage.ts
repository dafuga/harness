// @harness-uid u_fyf7e7kyi5
import {
	codexComposer,
	paneControls
} from '../../../services/projects-sessions/watchdog-pane-service/codexPaneComposer';
import type { WatchdogPane } from '../../../services/projects-sessions/WatchdogPaneService.types';
import { geminiComposerBox, geminiDraft } from './trackerGeminiPaneComposer';
import type { TrackerAddressedCli } from '../TrackerTmuxAdapter.types';
import { claudeDraft, claudeComposerBox } from './submitClaudeTrackerDraft';

const unspaced = (value: string) => value.replace(/\s+/gu, '');
const messageRow = /^\s*[↳▸›❯>]\s+/u;

/** Match the address at the start of a rendered queue or transcript row, outside the composer. */
export function trackerMessageVisible(
	pane: WatchdogPane,
	cli: TrackerAddressedCli,
	message: string
) {
	const lines = pane.screen?.split('\n') ?? [];
	const plain = lines.map((row) => row.replace(paneControls, ''));
	const box = messageComposer(cli, pane.y, lines, plain);
	if (!box) return false;
	const address = unspaced(message.slice(0, 76));
	return plain.some((row, index) => {
		if (index >= box.top && index < box.bottom) return false;
		return messageRow.test(row) && renderedAddress(plain, index).startsWith(address);
	});
}

function messageComposer(cli: TrackerAddressedCli, y: number, lines: string[], plain: string[]) {
	if (cli === 'claude') return claudeComposerBox(plain, y);
	if (cli === 'gemini') return geminiComposerBox(plain, y);
	const codex = codexComposer(lines, y);
	return codex ? { top: codex.row, bottom: codex.row + codex.draft.split('\n').length } : null;
}

function renderedAddress(plain: string[], index: number) {
	const wrapped = plain
		.slice(index + 1, index + 3)
		.filter((line) => /^\s+\S/u.test(line) && !messageRow.test(line));
	return unspaced([plain[index].replace(messageRow, ''), ...wrapped].join(''));
}

export function trackerPaneDraft(pane: WatchdogPane, cli: TrackerAddressedCli, message: string) {
	if (cli === 'claude') return claudeDraft(pane, message, false);
	const draft =
		cli === 'gemini'
			? geminiDraft(pane)
			: codexComposer(pane.screen?.split('\n') ?? [], pane.y)?.draft;
	if (draft === '' && pane.x === 2) return 'empty';
	return draft && unspaced(draft) === unspaced(message) ? 'ours' : 'other';
}

// @harness-uid u_fyf7e7kyi5
import { setTimeout as delay } from 'node:timers/promises';
import { submitClaudeTrackerDraft } from './submitClaudeTrackerDraft';
import { trackerMessageVisible, trackerPaneDraft } from './trackerPaneMessage';
import { trackerPaneFormat, trackerTmuxKeys } from './trackerTmuxPane';
import {
	codexComposer,
	codexWorking,
	paneControls
} from '../../../services/projects-sessions/watchdog-pane-service/codexPaneComposer';
import type {
	TrackerTmuxNudge,
	TrackerTmuxNudgeResult,
	TrackerTmuxPane
} from '../TrackerTmuxAdapter.types';

const claudeWorking = /^\s*[^\w\s]+\s*[^\n]*(?:esc to interrupt|ctrl\+c to interrupt)\b/imu;

type DraftEffects = {
	capture: () => Promise<TrackerTmuxPane | undefined>;
	submit: (draft: TrackerTmuxPane) => Promise<boolean>;
};

async function submitCodexTrackerDraft(
	input: TrackerTmuxNudge,
	before: TrackerTmuxPane,
	effects: DraftEffects,
	signal: AbortSignal
): Promise<TrackerTmuxNudgeResult> {
	const { message, strictReceipt } = input;
	const enterLimit = input.delivery ? 1 : 3;
	const expected = message.trim();
	const marker = `[Pasted Content ${Array.from(message).length} chars]`;
	const workingBefore = isWorking(
		before.pane.y,
		before.pane.screen?.replace(paneControls, '') ?? '',
		'codex'
	);
	await delay(1000, undefined, { signal });
	const observe = (sent: boolean) =>
		observeCodexDraft(
			effects.capture,
			{ expected, marker, canConfirm: sent && !workingBefore, sent, strictReceipt },
			signal
		);
	let state = await observe(false);
	for (let attempt = 0; attempt < enterLimit && state !== 'delivered' && state; attempt++) {
		if (!(await effects.submit(state))) return 'unsubmitted';
		state = await observe(true);
	}
	return state === 'delivered' ? 'delivered' : 'unsubmitted';
}

async function submitGeminiTrackerDraft(
	message: string,
	{ capture, submit }: DraftEffects,
	signal: AbortSignal
): Promise<TrackerTmuxNudgeResult> {
	let entered = false;
	for (let poll = 0; poll < 16; poll++) {
		await delay(250, undefined, { signal });
		const current = await capture();
		if (!current) break;
		if (entered && trackerMessageVisible(current.pane, 'gemini', message)) return 'delivered';
		if (!entered && trackerPaneDraft(current.pane, 'gemini', message) === 'ours')
			entered = await submit(current);
	}
	return 'unsubmitted';
}

interface CodexDraftObservation {
	expected: string;
	marker: string;
	canConfirm: boolean;
	sent: boolean;
	strictReceipt?: boolean;
}

async function observeCodexDraft(
	capture: DraftEffects['capture'],
	observation: CodexDraftObservation,
	signal: AbortSignal
): Promise<TrackerTmuxPane | 'delivered' | undefined> {
	let draft: TrackerTmuxPane | undefined;
	for (let poll = 0; poll <= 4; poll++) {
		if (observation.sent || poll > 0) await delay(250, undefined, { signal });
		const current = await capture();
		if (!current) return undefined;
		const state = codexPaneState(current.pane, observation);
		if (state === 'delivered') return state;
		draft = state === 'draft' ? current : undefined;
		if (draft && !observation.sent) return draft;
	}
	return draft;
}

function codexPaneState(
	pane: TrackerTmuxPane['pane'],
	{ expected, marker, canConfirm, sent, strictReceipt }: CodexDraftObservation
): 'draft' | 'delivered' | undefined {
	const text = codexComposer(pane.screen?.split('\n') ?? [], pane.y)?.draft;
	if (text?.trim() === marker || matchesVisiblePrompt(text, expected)) return 'draft';
	const confirmed = strictReceipt
		? trackerMessageVisible(pane, 'codex', expected)
		: codexAccepted(pane, text, canConfirm);
	return sent && confirmed ? 'delivered' : undefined;
}

export function codexAccepted(
	{ screen, y }: TrackerTmuxPane['pane'],
	draft: string | undefined,
	canConfirm: boolean
): boolean {
	return (
		draft === '' ||
		Boolean(
			draft === undefined &&
			canConfirm &&
			screen &&
			isWorking(y, screen.replace(paneControls, ''), 'codex')
		)
	);
}

/** tmux wraps the composer onto indented rows. Ignore only whitespace at those row boundaries. */
function matchesVisiblePrompt(text: string | undefined, expected: string): boolean {
	if (!text || !expected) return false;
	let offset = 0;
	for (const row of text.split('\n')) {
		const part = row.trim();
		while (expected[offset] === ' ') offset++;
		if (!expected.startsWith(part, offset)) return false;
		offset += part.length;
	}
	return offset === expected.length;
}

function isWorking(cursor: number, text: string, cli: TrackerTmuxNudge['cli']): boolean {
	// The live activity line is near the composer. Scrollback can contain old copies.
	const lines = text.trimEnd().split('\n');
	const nearby = lines.slice(Math.max(0, cursor - 7), Math.max(cursor + 6, lines.length - 2));
	return (cli === 'codex' ? codexWorking : claudeWorking).test(nearby.join('\n'));
}

export async function sendTrackerTmuxNudge(
	input: TrackerTmuxNudge,
	before: TrackerTmuxPane,
	effects: {
		command: (args: string[]) => Promise<{ code: number; stdout: string }>;
		capture: () => Promise<TrackerTmuxPane | undefined>;
	},
	signal: AbortSignal
): Promise<TrackerTmuxNudgeResult> {
	const { id, raw } = before;
	const send = (layout: string, keys: string) =>
		guardTrackerPaneKeys(id, layout, keys, effects.command);
	const claude = input.cli === 'claude';
	if (!input.resumeDraft && !(await send(raw, trackerTmuxKeys(id, input.message)))) return 'busy';
	const submit = (draft: TrackerTmuxPane) => send(draft.raw, trackerTmuxKeys(id));
	const { capture } = effects;
	if (input.cli === 'gemini')
		return submitGeminiTrackerDraft(input.message, { capture, submit }, signal);
	if (!claude) return submitCodexTrackerDraft(input, before, { capture, submit }, signal);
	const working = ({ y, screen }: TrackerTmuxPane['pane']) =>
		isWorking(y, screen?.replace(paneControls, '') ?? '', 'claude');
	const confirmed = input.strictReceipt
		? (pane: TrackerTmuxPane['pane']) => trackerMessageVisible(pane, 'claude', input.message)
		: undefined;
	return (await submitClaudeTrackerDraft(
		input.message,
		{ capture, submit, working, confirmed },
		signal
	))
		? 'delivered'
		: 'unsubmitted';
}

export async function guardTrackerPaneKeys(
	id: string,
	layout: string,
	keys: string,
	command: (args: string[]) => Promise<{ code: number; stdout: string }>
): Promise<boolean> {
	const result = await command([
		'if-shell',
		'-F',
		'-t',
		id,
		`#{==:${trackerPaneFormat},${layout}}`,
		keys
	]);
	return result.code === 0 && result.stdout.trim() === 'tracker-watchdog-sent';
}

export async function trackerTmuxCwd(
	id: string,
	command: (args: string[]) => Promise<{ code: number; stdout: string }>
) {
	const result = await command(['display-message', '-p', '-t', id, '#{pane_current_path}']);
	const path = result.stdout.trimEnd();
	return result.code === 0 && /^\/[^\p{Cc}]{0,4095}$/u.test(path) ? path : undefined;
}

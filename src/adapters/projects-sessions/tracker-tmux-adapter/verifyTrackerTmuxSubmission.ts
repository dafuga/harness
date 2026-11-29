// @harness-uid u_fyf7e7kyi5
import { setTimeout as delay } from 'node:timers/promises';
import { submitClaudeTrackerDraft } from './submitClaudeTrackerDraft';
import { trackerPaneFormat, trackerTmuxKeys } from './trackerTmuxPane';
import {
	codexComposer,
	codexSubmittedPrompt,
	paneControls
} from '../../../services/projects-sessions/watchdog-pane-service/codexPaneComposer';
import type {
	TrackerTmuxNudge,
	TrackerTmuxNudgeResult,
	TrackerTmuxPane
} from '../TrackerTmuxAdapter.types';

const codexWorking = /^\s*(?:[•◦·]\s*)?(?:Working|Thinking)\b.*\besc to interrupt\b/imu;
const claudeWorking = /^\s*[^\w\s]+\s*[^\n]*(?:esc to interrupt|ctrl\+c to interrupt)\b/imu;

async function submitCodexTrackerDraft(
	message: string,
	before: TrackerTmuxPane,
	effects: {
		capture: () => Promise<TrackerTmuxPane | undefined>;
		submit: (draft: TrackerTmuxPane) => Promise<boolean>;
	},
	signal: AbortSignal
): Promise<TrackerTmuxNudgeResult> {
	const matches = (text: string | undefined) =>
		text?.replace(/\s+/gu, '') === message.replace(/\s+/gu, '');
	const previous = before.pane.screen?.split('\n') ?? [];
	const wasSubmitted = matches(codexSubmittedPrompt(previous, before.pane.y));
	let firstEnter = -1;
	let lastEnter = -1;
	for (let poll = 0; poll <= 4 || (lastEnter >= 0 && poll <= lastEnter + 4); poll++) {
		await delay(poll === 0 ? 1000 : 250, undefined, { signal });
		const current = await effects.capture();
		if (!current) return 'busy';
		const { screen, y } = current.pane;
		if (screen === null) continue;
		const lines = screen.split('\n');
		const ours = matches(codexComposer(lines, y)?.draft);
		if (!ours && firstEnter >= 0 && confirmsCodexSubmission(screen, y, wasSubmitted, matches))
			return 'delivered';
		if (!ours) continue;
		if (lastEnter !== firstEnter && poll === lastEnter + 4) return 'unsubmitted';
		if (firstEnter === -1 || (firstEnter === lastEnter && poll >= firstEnter + 4)) {
			if (!(await effects.submit(current))) return 'busy';
			if (firstEnter === -1) firstEnter = poll;
			lastEnter = poll;
		}
	}
	return 'busy';
}

function confirmsCodexSubmission(
	screen: string,
	y: number,
	wasSubmitted: boolean,
	matches: (text: string) => boolean
) {
	return (
		isWorking(y, screen.replace(paneControls, ''), 'codex') ||
		(!wasSubmitted && matches(codexSubmittedPrompt(screen.split('\n'), y)))
	);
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
	const send = async (layout: string, keys: string) => {
		const result = await effects.command([
			'if-shell',
			'-F',
			'-t',
			id,
			`#{==:${trackerPaneFormat},${layout}}`,
			keys
		]);
		return result.code === 0 && result.stdout.trim() === 'tracker-watchdog-sent';
	};
	const claude = input.cli === 'claude';
	if (!(await send(raw, trackerTmuxKeys(id, input.message, false)))) return 'busy';
	const submit = (draft: TrackerTmuxPane) => send(draft.raw, trackerTmuxKeys(id));
	const { capture } = effects;
	if (!claude) return submitCodexTrackerDraft(input.message, before, { capture, submit }, signal);
	const working = ({ y, screen }: TrackerTmuxPane['pane']) =>
		isWorking(y, screen?.replace(paneControls, '') ?? '', 'claude');
	return (await submitClaudeTrackerDraft(input.message, { capture, submit, working }, signal))
		? 'delivered'
		: 'busy';
}

export async function trackerTmuxCwd(
	id: string,
	command: (args: string[]) => Promise<{ code: number; stdout: string }>
) {
	const result = await command(['display-message', '-p', '-t', id, '#{pane_current_path}']);
	const path = result.stdout.trimEnd();
	return result.code === 0 && /^\/[^\p{Cc}]{0,4095}$/u.test(path) ? path : undefined;
}

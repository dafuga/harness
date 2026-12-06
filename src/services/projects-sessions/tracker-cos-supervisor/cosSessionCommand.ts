// @harness-uid u_vb76kg5wbb
import { claudeUnattendedResume } from '../../../utils/projects-sessions/claudeUnattendedResume';
import type { CosRestartMode, CosSupervisorOptions } from '../TrackerCosSupervisorService.types';

// A tmux server first started from inside an agent session would pass these on.
const inheritedAgentVariables = [
	'CLAUDECODE',
	'CLAUDE_CODE_ENTRYPOINT',
	'CLAUDE_CODE_SESSION_ID',
	'CLAUDE_CODE_CHILD_SESSION'
];

/** The shell line tmux runs. The pane stays open afterwards, as in a hand-opened session. */
export function cosSessionCommand(
	options: CosSupervisorOptions,
	conversation: { mode: CosRestartMode; sessionId: string }
): string {
	const { claude, name, model, effort, prompts } = options;
	const { mode, sessionId } = conversation;
	const launch = [
		claude,
		'--dangerously-skip-permissions',
		'--remote-control',
		name,
		'--model',
		model,
		'--effort',
		effort,
		'--settings',
		JSON.stringify({ env: claudeUnattendedResume() }),
		mode === 'resume' ? '--resume' : '--session-id',
		sessionId,
		prompts[mode]
	];
	return [
		'export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"',
		`unset ${inheritedAgentVariables.join(' ')}`,
		launch.map(shellWord).join(' '),
		'exec "${SHELL:-/bin/sh}" -l'
	].join('; ');
}

function shellWord(word: string): string {
	return `'${word.replaceAll("'", `'\\''`)}'`;
}

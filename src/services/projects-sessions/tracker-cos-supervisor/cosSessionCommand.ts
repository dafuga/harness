// @harness-uid u_vb76kg5wbb
import { z } from 'zod';
import { claudeUnattendedResume } from '../../../utils/projects-sessions/claudeUnattendedResume';
import type {
	CosLaunch,
	CosLifecycle,
	CosConfig,
	CosRestartMode,
	CosSupervisorOptions
} from '../TrackerCosSupervisorService.types';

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

const identifier = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/);
const config = z
	.object({
		provider: z.enum(['claude', 'agy', 'codex']),
		model: identifier,
		effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']),
		node: identifier
	})
	.strict();

export function cosConfig(current?: CosConfig, patch: Record<string, string> = {}): CosConfig {
	const prior = config.parse(
		current ?? {
			provider: 'claude',
			model: 'claude-opus-5-5',
			effort: 'high',
			node: 'daniel-primary-mbp'
		}
	);
	if (patch.provider && patch.provider !== prior.provider && (!patch.model || !patch.effort))
		throw Error('Changing provider requires model and effort');
	return config.parse({ ...prior, ...patch });
}

/** Stream providers receive the actual instructions, never shell commands or file references. */
export function cosLaunch(
	settings: CosConfig,
	context: ReturnType<CosLifecycle['context']>,
	resume?: string
): CosLaunch {
	const selected = config.parse(settings);
	if (selected.provider === 'codex') throw Error('codex-stream is not connected');
	const parts = [context.system, context.instructions, context.skill, context.handoff];
	if (parts.some((text) => !text?.trim())) throw Error('Incomplete Chief of Staff context');
	return {
		strategy: selected.provider === 'agy' ? 'agy-stream' : 'claude-tmux',
		config: selected,
		resume,
		prompt: parts.join('\n\n')
	};
}

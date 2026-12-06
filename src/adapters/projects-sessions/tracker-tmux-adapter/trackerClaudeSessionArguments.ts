// @harness-uid u_5r4yfz7bnz
import { trackerEgressArguments } from '../../../utils/projects-sessions/trackerEgressPolicy';
import type { TrackerEgressPolicy } from '../../../utils/projects-sessions/trackerEgressPolicy.types';
import type { TrackerNativeLaunch } from './trackerManagedHostLauncher.types';

const disallowedTools = ['mcp__claude-artifacts__*', 'mcp__claude_ai_Claude_Docs__*'];

/**
 * Permission and session flags: skip prompts, disable external MCP/artifact publishing connectors,
 * name the session for Remote Control, fix its id so its transcript can be found, and keep
 * in-session model switches away from Fable unless the run itself is on Fable.
 */
export function claudeSessionArguments(
	model: string,
	launch: TrackerNativeLaunch,
	egress?: TrackerEgressPolicy
): string[] {
	const { sessionName, claudeSession } = launch;
	const availableModels = ['opus', 'sonnet', 'haiku', ...(/fable/i.test(model) ? ['fable'] : [])];
	const session = claudeSession ? ['--session-id', claudeSession] : [];
	if (!egress)
		return [
			'--dangerously-skip-permissions',
			'--strict-mcp-config',
			'--disallowedTools',
			disallowedTools.join(','),
			...(sessionName ? ['--remote-control', sessionName] : []),
			...session,
			'--settings',
			JSON.stringify({ availableModels })
		];
	// An egress-restricted session gets no remote channel. Claude takes one --settings value.
	const restricted = trackerEgressArguments('claude', egress);
	const at = restricted.indexOf('--settings') + 1;
	restricted[at] = JSON.stringify({ ...JSON.parse(restricted[at]), availableModels });
	const disallowedAt = restricted.indexOf('--disallowedTools') + 1;
	if (disallowedAt > 0)
		restricted[disallowedAt] = [restricted[disallowedAt], ...disallowedTools].join(',');
	else restricted.push('--disallowedTools', disallowedTools.join(','));
	return [...restricted, '--dangerously-skip-permissions', ...session];
}

// @harness-uid u_5r4yfz7bnz
import { trackerEgressArguments } from '../../../utils/projects-sessions/trackerEgressPolicy';
import type { TrackerEgressPolicy } from '../../../utils/projects-sessions/trackerEgressPolicy.types';
import {
	TRACKER_CLAUDE_DISALLOWED_ARTIFACT_TOOLS,
	claudeSandboxAllowedTools,
	claudeSandboxDisallowedTools,
	claudeSandboxSettings,
	claudeSandboxTools,
	resolveTrackerClaudeSandboxProfile
} from './trackerClaudeSandboxProfile';
import type { TrackerClaudeSandboxProfile } from './trackerClaudeSandboxProfile.types';
import type { TrackerNativeLaunch } from './trackerManagedHostLauncher.types';

/**
 * Permission and session flags: skip prompts, disable external MCP/artifact publishing connectors,
 * apply matching sandbox profiles (all Haiku sessions by default), name the session for Remote
 * Control, fix its id so its transcript can be found, and keep in-session model switches away from
 * Fable unless the run itself is on Fable.
 */
export function claudeSessionArguments(
	model: string,
	launch: TrackerNativeLaunch,
	egress?: TrackerEgressPolicy,
	configuredProfiles?: readonly TrackerClaudeSandboxProfile[]
): string[] {
	const availableModels = ['opus', 'sonnet', 'haiku', ...(/fable/i.test(model) ? ['fable'] : [])];
	const session = launch.claudeSession ? ['--session-id', launch.claudeSession] : [];
	const profile = resolveTrackerClaudeSandboxProfile(model, launch.itemKind, configuredProfiles);
	if (profile)
		return sandboxSessionArguments(profile, launch, { availableModels, session, egress });
	if (!egress)
		return [
			'--dangerously-skip-permissions',
			'--strict-mcp-config',
			'--disallowedTools',
			TRACKER_CLAUDE_DISALLOWED_ARTIFACT_TOOLS.join(','),
			...(launch.sessionName ? ['--remote-control', launch.sessionName] : []),
			...session,
			'--settings',
			JSON.stringify({ availableModels })
		];
	return egressSessionArguments(egress, availableModels, session);
}

function sandboxSessionArguments(
	profile: TrackerClaudeSandboxProfile,
	launch: TrackerNativeLaunch,
	options: { availableModels: string[]; session: string[]; egress?: TrackerEgressPolicy }
): string[] {
	const { sessionName, worktree, gitDirectory, stateDirectory, trackerHosts } = launch;
	const { availableModels, session, egress } = options;
	const sandbox = claudeSandboxSettings(profile, {
		worktree,
		gitDirectory,
		stateDirectory,
		trackerHosts: egress ? [...(trackerHosts ?? []), ...egress.hosts] : trackerHosts
	});
	const tools = claudeSandboxTools(profile);
	const allowed = claudeSandboxAllowedTools(profile, worktree);
	const disallowed = claudeSandboxDisallowedTools(profile, egress ? ['WebFetch', 'WebSearch'] : []);
	return [
		'--permission-mode',
		'dontAsk',
		'--strict-mcp-config',
		'--tools',
		tools.join(','),
		'--allowedTools',
		allowed.join(','),
		'--disallowedTools',
		disallowed.join(','),
		...(!egress && sessionName ? ['--remote-control', sessionName] : []),
		...session,
		'--settings',
		JSON.stringify({ availableModels, sandbox })
	];
}

function egressSessionArguments(
	egress: TrackerEgressPolicy,
	availableModels: string[],
	session: string[]
): string[] {
	// An egress-restricted session gets no remote channel. Claude takes one --settings value.
	const restricted = trackerEgressArguments('claude', egress);
	const at = restricted.indexOf('--settings') + 1;
	restricted[at] = JSON.stringify({ ...JSON.parse(restricted[at]), availableModels });
	const disallowedAt = restricted.indexOf('--disallowedTools') + 1;
	if (disallowedAt > 0)
		restricted[disallowedAt] = [
			restricted[disallowedAt],
			...TRACKER_CLAUDE_DISALLOWED_ARTIFACT_TOOLS
		].join(',');
	else restricted.push('--disallowedTools', TRACKER_CLAUDE_DISALLOWED_ARTIFACT_TOOLS.join(','));
	return [...restricted, '--dangerously-skip-permissions', ...session];
}

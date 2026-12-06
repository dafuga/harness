// @harness-uid u_5r4yfz7bnz
import { realpathSync } from 'node:fs';
import type {
	TrackerClaudeSandboxContext,
	TrackerClaudeSandboxProfile
} from './trackerClaudeSandboxProfile.types';

/** Baseline disallowed tools for every tracker-launched Claude Code session. */
export const TRACKER_CLAUDE_DISALLOWED_ARTIFACT_TOOLS = [
	'mcp__claude-artifacts__*',
	'mcp__claude_ai_Claude_Docs__*'
] as const;

/** Baseline disallowed tools for every sandboxed Claude Code session. */
export const TRACKER_CLAUDE_SANDBOX_DISALLOWED_TOOLS = [
	'mcp__*',
	...TRACKER_CLAUDE_DISALLOWED_ARTIFACT_TOOLS,
	'WebFetch',
	'WebSearch',
	'DesignSync',
	'Bash(open *)',
	'Bash(osascript *)',
	'Bash(xdg-open *)',
	'Bash(*open *)',
	'Bash(*osascript *)',
	'Bash(google-chrome *)',
	'Bash(chromium *)',
	'Bash(safari *)'
] as const;

const haikuTools = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash'] as const;

const haikuAllowedTools = [
	'Read',
	'Write',
	'Edit',
	'Glob',
	'Grep',
	'Bash(harness *)',
	'Bash(bun *)',
	'Bash(git *)',
	'Bash(tracker *)'
] as const;

const haikuAllowedDomains = [
	'api.anthropic.com',
	'console.anthropic.com',
	'github.com',
	'api.github.com',
	'codeload.github.com',
	'objects.githubusercontent.com',
	'raw.githubusercontent.com',
	'127.0.0.1'
] as const;

/** Built-in sandbox profiles: every Haiku session is sandboxed by default. */
export const DEFAULT_TRACKER_CLAUDE_SANDBOX_PROFILES: readonly TrackerClaudeSandboxProfile[] = [
	{
		name: 'haiku-design',
		models: ['haiku'],
		itemKinds: ['design'],
		tools: haikuTools,
		allowedTools: haikuAllowedTools,
		disallowedTools: TRACKER_CLAUDE_SANDBOX_DISALLOWED_TOOLS,
		allowedDomains: haikuAllowedDomains
	},
	{
		name: 'haiku-default',
		models: ['haiku'],
		tools: haikuTools,
		allowedTools: haikuAllowedTools,
		disallowedTools: TRACKER_CLAUDE_SANDBOX_DISALLOWED_TOOLS,
		allowedDomains: haikuAllowedDomains
	}
];

function matchesModel(profile: TrackerClaudeSandboxProfile, model: string): boolean {
	const lowered = model.toLowerCase();
	return profile.models.some((pattern) => lowered.includes(pattern.toLowerCase()));
}

function matchesKind(profile: TrackerClaudeSandboxProfile, itemKind?: string): boolean {
	if (!profile.itemKinds?.length) return true;
	if (!itemKind) return false;
	const lowered = itemKind.toLowerCase();
	return profile.itemKinds.some((kind) => kind.toLowerCase() === lowered);
}

/**
 * Pick the most specific matching sandbox profile: configured profiles first (exact item kind
 * before wildcard), then built-in defaults (which sandbox every Haiku session).
 */
export function resolveTrackerClaudeSandboxProfile(
	model: string,
	itemKind?: string,
	configured: readonly TrackerClaudeSandboxProfile[] = []
): TrackerClaudeSandboxProfile | undefined {
	const groups = [configured, DEFAULT_TRACKER_CLAUDE_SANDBOX_PROFILES];
	for (const group of groups) {
		const exact = group.find(
			(profile) =>
				Boolean(profile.itemKinds?.length) &&
				matchesModel(profile, model) &&
				matchesKind(profile, itemKind)
		);
		if (exact) return exact;
		const fallback = group.find(
			(profile) => !profile.itemKinds?.length && matchesModel(profile, model)
		);
		if (fallback) return fallback;
	}
	return undefined;
}

/** Build the Claude Code sandbox settings object for a resolved sandbox profile. */
export function claudeSandboxSettings(
	profile: TrackerClaudeSandboxProfile,
	context: TrackerClaudeSandboxContext = {}
): Record<string, unknown> {
	const allowWrite = unique([
		context.worktree,
		context.gitDirectory,
		context.stateDirectory,
		...(profile.extraAllowWrite ?? [])
	]);
	const allowedDomains = unique([...profile.allowedDomains, ...(context.trackerHosts ?? [])]);
	return {
		enabled: true,
		autoAllowBashIfSandboxed: false,
		allowUnsandboxedCommands: false,
		...(allowWrite.length ? { filesystem: { allowWrite } } : {}),
		network: { allowedDomains }
	};
}

/** Built-in tools for a sandboxed profile, always excluding any mcp__ entry. */
export function claudeSandboxTools(profile: TrackerClaudeSandboxProfile): string[] {
	return unique(profile.tools.filter((tool) => !isMcpToolRule(tool)));
}

/**
 * Explicit --allowedTools for a sandboxed profile: strips any mcp__ wildcard/tool, and scopes
 * bare Write/Edit rules to the attempt worktree so files outside the worktree cannot be written.
 */
export function claudeSandboxAllowedTools(
	profile: TrackerClaudeSandboxProfile,
	worktree?: string
): string[] {
	const roots = worktreeRoots(worktree);
	const rules: string[] = [];
	for (const rule of profile.allowedTools) {
		const trimmed = rule.trim();
		if (!trimmed || isMcpToolRule(trimmed)) continue;
		if ((trimmed === 'Write' || trimmed === 'Edit') && roots.length) {
			for (const root of roots) rules.push(`${trimmed}(/${root}/**)`);
			continue;
		}
		rules.push(trimmed);
	}
	return unique(rules);
}

/** Merge baseline and profile-specific disallowed tools without duplicates. */
export function claudeSandboxDisallowedTools(
	profile: TrackerClaudeSandboxProfile,
	extra: readonly string[] = []
): string[] {
	return unique([...TRACKER_CLAUDE_SANDBOX_DISALLOWED_TOOLS, ...profile.disallowedTools, ...extra]);
}

function isMcpToolRule(rule: string): boolean {
	return rule.trim().toLowerCase().startsWith('mcp__');
}

function worktreeRoots(worktree?: string): string[] {
	const trimmed = worktree?.trim();
	if (!trimmed) return [];
	const normalized = trimmed.replace(/\/+$/, '');
	try {
		const real = realpathSync(normalized).replace(/\/+$/, '');
		return unique([normalized, real]);
	} catch {
		return [normalized];
	}
}

function unique(values: readonly (string | undefined)[]): string[] {
	return [...new Set(values.filter((value): value is string => Boolean(value?.trim())))];
}

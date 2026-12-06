import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { claudeSessionArguments } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerClaudeSessionArguments';
import { trackerManagedProviderCommand } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedProviderCommands';
import { trackerHostEffectsSchema } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostEffectsSchema';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';

function csvFlagValues(argv: string[], flag: string): string[] {
	const index = argv.indexOf(flag);
	if (index < 0) return [];
	return (argv[index + 1] ?? '')
		.split(',')
		.map((entry) => entry.trim())
		.filter(Boolean);
}

function claudeSettings(argv: string[]): Record<string, unknown> {
	const index = argv.indexOf('--settings');
	return index >= 0 ? (JSON.parse(argv[index + 1] ?? '{}') as Record<string, unknown>) : {};
}

const native = { codex: '/bin/codex', claude: '/bin/claude', profile: '/profile' };
const claudeRequest = (model = 'claude-haiku-5-5', itemKind?: string): TrackerHostStartRequest => ({
	node: 'daniel-primary-mbp',
	runId: 1,
	itemId: 'gzq6ngp2w9',
	itemKind,
	backend: 'native',
	repo: '/tmp/repo',
	brief: '# Fixture',
	key: JSON.stringify(['gzq6ngp2w9', 'reserved', 1]),
	platform: 'macos',
	queuedAt: Date.now(),
	selection: { provider: 'claude', model, intelligence: 'medium' }
});

test('every Haiku session starts in a sandbox profile with strict MCP, explicit allowlist, denylist, and sandbox settings', async () => {
	const command = await trackerManagedProviderCommand(
		{ native },
		{
			...claudeRequest('claude-haiku-5-5', 'design'),
			sandbox: { worktree: '/state/attempts/run1/worktree', stateDirectory: '/state/attempts' }
		},
		'/state/attempts/run1/brief.md',
		'darwin'
	);
	expect(command).toBeDefined();
	const argv = command!.argv;
	expect(argv).toContain('--strict-mcp-config');
	expect(argv).not.toContain('--mcp-config');
	expect(csvFlagValues(argv, '--tools')).toEqual(['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash']);
	expect(csvFlagValues(argv, '--allowedTools')).toEqual(
		expect.arrayContaining([
			'Read',
			'Write',
			'Edit',
			'Bash(harness *)',
			'Bash(bun *)',
			'Bash(git *)',
			'Bash(tracker *)'
		])
	);
	expect(csvFlagValues(argv, '--disallowedTools')).toEqual(
		expect.arrayContaining([
			'mcp__*',
			'mcp__claude-artifacts__*',
			'mcp__claude_ai_Claude_Docs__*',
			'WebFetch',
			'WebSearch',
			'DesignSync',
			'Bash(open *)',
			'Bash(osascript *)',
			'Bash(xdg-open *)'
		])
	);
	const settings = claudeSettings(argv);
	expect(settings.sandbox).toMatchObject({
		enabled: true,
		autoAllowBashIfSandboxed: true,
		allowUnsandboxedCommands: false,
		filesystem: { allowWrite: ['/state/attempts/run1/worktree', '/state/attempts'] }
	});
	const domains = (settings.sandbox as { network: { allowedDomains: string[] } }).network
		.allowedDomains;
	expect(domains).toEqual(
		expect.arrayContaining(['api.anthropic.com', 'github.com', 'api.github.com', '127.0.0.1'])
	);
	expect(domains).not.toContain('claude.ai');
});

test('launcher config sandboxProfiles lets other models opt in per model and item kind', async () => {
	const parsed = trackerHostEffectsSchema.parse({
		mode: 'active',
		checkpoint: 'test-sandbox',
		launch: {
			managed: {
				tmux: '/usr/bin/tmux',
				stateDirectory: '/tmp/tracker-state',
				trackerBinDirectory: '/tmp/tracker-bin',
				native: {
					...native,
					sandboxProfiles: [
						{
							name: 'sonnet-design',
							models: ['sonnet'],
							itemKinds: ['design'],
							tools: ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash'],
							allowedTools: ['Read', 'Write', 'Edit', 'Bash(harness *)', 'Bash(git *)'],
							disallowedTools: ['mcp__*', 'Bash(open *)', 'Bash(osascript *)'],
							allowedDomains: ['api.anthropic.com', 'github.com', '127.0.0.1']
						}
					]
				}
			},
			repositories: { harness: { repo: '/tmp/harness', platform: 'macos' } }
		}
	});
	if (parsed.mode !== 'active' || !parsed.launch || !('managed' in parsed.launch)) return;
	const command = await trackerManagedProviderCommand(
		{ native: parsed.launch.managed.native },
		{
			...claudeRequest('claude-sonnet-5-5', 'design'),
			sandbox: {
				worktree: '/tmp/tracker-state/run1/worktree',
				stateDirectory: '/tmp/tracker-state'
			}
		},
		'/tmp/tracker-state/run1/brief.md',
		'darwin'
	);
	expect(command).toBeDefined();
	expect(csvFlagValues(command!.argv, '--tools')).toEqual([
		'Read',
		'Write',
		'Edit',
		'Glob',
		'Grep',
		'Bash'
	]);
	expect(csvFlagValues(command!.argv, '--allowedTools')).toContain('Bash(harness *)');
	expect(claudeSettings(command!.argv).sandbox).toMatchObject({ enabled: true });
});

test('real claude CLI init with Haiku sandbox args reports zero MCP servers, sandbox enabled, and no browser or mcp tools', () => {
	const claudeBin = `${process.env.HOME}/.local/bin/claude`;
	if (!existsSync(claudeBin)) return;
	const args = claudeSessionArguments('claude-haiku-5-5', {
		prompt: 'Reply OK',
		itemId: 'gzq6ngp2w9',
		itemKind: 'design',
		worktree: process.cwd(),
		stateDirectory: '/tmp/tracker-state-test'
	});
	const result = spawnSync(
		claudeBin,
		[
			'-p',
			'--model',
			'claude-haiku-5-5',
			...args,
			'--output-format',
			'stream-json',
			'--verbose',
			'--max-turns',
			'1',
			'--no-session-persistence',
			'Reply OK'
		],
		{ encoding: 'utf8', timeout: 15_000 }
	);
	const initLine = (result.stdout ?? '')
		.split('\n')
		.find((line) => line.includes('"subtype":"init"'));
	expect(initLine).toBeTruthy();
	const init = JSON.parse(initLine!) as {
		tools: string[];
		mcp_servers: unknown[];
		sandbox_enabled?: boolean;
	};
	expect(init.mcp_servers).toEqual([]);
	expect(init.sandbox_enabled).toBe(true);
	expect(init.tools.some((tool) => tool.startsWith('mcp__'))).toBe(false);
	expect(init.tools).not.toContain('WebFetch');
	expect(init.tools).not.toContain('WebSearch');
	expect(init.tools).not.toContain('DesignSync');
	expect(init.tools).toEqual(
		expect.arrayContaining(['Bash', 'Edit', 'Glob', 'Grep', 'Read', 'Write'])
	);
});

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { claudeSessionArguments } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerClaudeSessionArguments';
import { trackerManagedProviderCommand } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedProviderCommands';
import { trackerHostEffectsSchema } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostEffectsSchema';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';

function csvFlagValues(argv: string[], flag: string): string[] {
	const index = argv.indexOf(flag);
	return index < 0
		? []
		: (argv[index + 1] ?? '')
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

test('every Haiku session starts in dontAsk sandbox with strict MCP, scoped Write/Edit, and denylist', async () => {
	const sandboxCtx = {
		worktree: '/state/attempts/run1/worktree',
		gitDirectory: '/tmp/repo/.git',
		stateDirectory: '/state/attempts'
	};
	const command = await trackerManagedProviderCommand(
		{ native },
		{ ...claudeRequest('claude-haiku-5-5', 'design'), sandbox: sandboxCtx },
		'/state/attempts/run1/brief.md',
		'darwin'
	);
	const argv = command!.argv;
	expect(argv).not.toContain('--dangerously-skip-permissions');
	expect(argv[argv.indexOf('--permission-mode') + 1]).toBe('dontAsk');
	expect(argv).toContain('--strict-mcp-config');
	expect(argv).not.toContain('--mcp-config');
	expect(csvFlagValues(argv, '--tools')).toEqual(['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash']);
	const allowed = csvFlagValues(argv, '--allowedTools');
	expect(allowed).toEqual(
		expect.arrayContaining([
			'Read',
			'Write(//state/attempts/run1/worktree/**)',
			'Edit(//state/attempts/run1/worktree/**)',
			'Bash(harness *)',
			'Bash(bun *)',
			'Bash(git *)',
			'Bash(tracker *)'
		])
	);
	expect(allowed).not.toContain('Write');
	expect(allowed).not.toContain('Edit');
	expect(csvFlagValues(argv, '--disallowedTools')).toEqual(
		expect.arrayContaining([
			'mcp__*',
			'mcp__claude-artifacts__*',
			'WebFetch',
			'Bash(open *)',
			'Bash(osascript *)'
		])
	);
	const sandbox = claudeSettings(argv).sandbox as { network: { allowedDomains: string[] } };
	expect(sandbox).toMatchObject({
		enabled: true,
		autoAllowBashIfSandboxed: false,
		allowUnsandboxedCommands: false,
		filesystem: {
			allowWrite: ['/state/attempts/run1/worktree', '/tmp/repo/.git', '/state/attempts']
		}
	});
	expect(sandbox.network.allowedDomains).toEqual(
		expect.arrayContaining(['api.anthropic.com', 'github.com', 'api.github.com', '127.0.0.1'])
	);
	expect(sandbox.network.allowedDomains).not.toContain('claude.ai');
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

test('real claude CLI init with Haiku sandbox ignores project .mcp.json and excludes browser/mcp tools', () => {
	const claudeBin = `${process.env.HOME}/.local/bin/claude`;
	if (!existsSync(claudeBin)) return;
	const root = mkdtempSync(join(tmpdir(), 'haiku-sandbox-init-'));
	try {
		const worktree = join(root, 'worktree');
		mkdirSync(worktree, { recursive: true });
		writeFileSync(
			join(worktree, '.mcp.json'),
			JSON.stringify({ mcpServers: { 'project-mcp': { command: '/bin/echo', args: ['hi'] } } })
		);
		const args = claudeSessionArguments('claude-haiku-5-5', {
			prompt: 'Reply OK',
			itemId: 'gzq6ngp2w9',
			itemKind: 'design',
			worktree,
			stateDirectory: join(root, 'state')
		});
		const cliArgs = [
			'-p',
			'--model',
			'claude-haiku-5-5',
			...args,
			'--output-format',
			'stream-json'
		];
		const result = spawnSync(
			claudeBin,
			[...cliArgs, '--verbose', '--max-turns', '1', '--no-session-persistence', 'Reply OK'],
			{ cwd: worktree, encoding: 'utf8', timeout: 20_000 }
		);
		const initLine = (result.stdout ?? '').split('\n').find((l) => l.includes('"subtype":"init"'));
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
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

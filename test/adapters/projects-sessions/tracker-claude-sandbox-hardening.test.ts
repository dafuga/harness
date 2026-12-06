import { expect, test } from 'vitest';
import { claudeSessionArguments } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerClaudeSessionArguments';
import { trackerManagedProviderCommand } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedProviderCommands';
import { resumedProviderCommand } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedResume';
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

const native = { codex: '/bin/codex', claude: '/bin/claude', profile: '/profile' };
const haikuDesignRequest: TrackerHostStartRequest = {
	node: 'daniel-primary-mbp',
	runId: 2,
	itemId: 'gzq6ngp2w9',
	itemKind: 'design',
	backend: 'native',
	repo: '/tmp/repo',
	brief: '# Fixture',
	key: JSON.stringify(['gzq6ngp2w9', 'reserved', 2]),
	platform: 'macos',
	queuedAt: Date.now(),
	selection: { provider: 'claude', model: 'claude-haiku-5-5', intelligence: 'medium' }
};

test('resumed Haiku sessions keep dontAsk sandbox and retarget Write/Edit and allowWrite to the resumed worktree', async () => {
	const command = await trackerManagedProviderCommand(
		{ native },
		{
			...haikuDesignRequest,
			sandbox: { worktree: '/state/attempts/run2/worktree', stateDirectory: '/state/attempts' }
		},
		'/state/attempts/run2/brief.md',
		'darwin'
	);
	const resumed = resumedProviderCommand(command!, haikuDesignRequest, {
		session: '11111111-1111-4111-8111-111111111111',
		briefPath: '/state/attempts/run2/brief.md',
		worktree: '/state/attempts/prior/worktree'
	});
	expect(resumed.argv).not.toContain('--dangerously-skip-permissions');
	expect(resumed.argv[resumed.argv.indexOf('--permission-mode') + 1]).toBe('dontAsk');
	const allowed = csvFlagValues(resumed.argv, '--allowedTools');
	expect(allowed).toContain('Write(//state/attempts/prior/worktree/**)');
	expect(allowed).toContain('Edit(//state/attempts/prior/worktree/**)');
	expect(allowed).not.toContain('Write(//state/attempts/run2/worktree/**)');
	const settings = JSON.parse(resumed.argv[resumed.argv.indexOf('--settings') + 1] ?? '{}') as {
		sandbox: { filesystem: { allowWrite: string[] } };
	};
	expect(settings.sandbox.filesystem.allowWrite).toContain('/state/attempts/prior/worktree');
});

test('sandbox profiles strip mcp__ wildcards from tools and allowedTools even if configured', () => {
	const args = claudeSessionArguments(
		'claude-haiku-5-5',
		{
			prompt: 'Read your brief',
			itemId: 'gzq6ngp2w9',
			itemKind: 'design',
			worktree: '/state/attempts/run1/worktree',
			stateDirectory: '/state/attempts'
		},
		undefined,
		[
			{
				name: 'misconfigured-haiku',
				models: ['haiku'],
				itemKinds: ['design'],
				tools: ['Read', 'Write', 'mcp__claude-artifacts__create'],
				allowedTools: ['Read', 'Write', 'mcp__*', 'mcp__claude-artifacts__*'],
				disallowedTools: [],
				allowedDomains: ['api.anthropic.com']
			}
		]
	);
	expect(csvFlagValues(args, '--tools')).toEqual(['Read', 'Write']);
	expect(csvFlagValues(args, '--allowedTools').some((t) => t.startsWith('mcp__'))).toBe(false);
	expect(csvFlagValues(args, '--disallowedTools')).toContain('mcp__*');
});

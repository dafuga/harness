import { expect, test } from 'vitest';
import { claudeSessionArguments } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerClaudeSessionArguments';
import { trackerManagedProviderCommand } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedProviderCommands';
import { resumedProviderCommand } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedResume';
import { trackerEgressPolicy } from '../../../src/utils/projects-sessions/trackerEgressPolicy';
import { designCanvasGuide } from '../../../src/guides/development-tooling/designCanvas';
import { trackerInstructionsBlock } from '../../../src/commands/projects-sessions/tracker-command/trackerInstructionsBlock';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';

function disallowedToolsOf(argv: string[]): string[] {
	const index = argv.indexOf('--disallowedTools');
	if (index < 0) return [];
	return (argv[index + 1] ?? '')
		.split(',')
		.map((entry) => entry.trim())
		.filter(Boolean);
}

const native = { codex: '/bin/codex', claude: '/bin/claude', profile: '/profile' };
const sonnetRequest: TrackerHostStartRequest = {
	node: 'daniel-primary-mbp',
	runId: 1,
	itemId: 'gzq6ngp2w9',
	backend: 'native',
	repo: '/tmp/repo',
	brief: '# Fixture',
	key: JSON.stringify(['gzq6ngp2w9', 'reserved', 1]),
	platform: 'macos',
	queuedAt: Date.now(),
	selection: { provider: 'claude', model: 'claude-sonnet-5-5', intelligence: 'medium' }
};

test('non-Haiku tracker-launched Claude sessions disable MCP connectors and exclude artifact and Claude Docs tools', async () => {
	const args = claudeSessionArguments('claude-sonnet-5-5', {
		prompt: 'Read your brief',
		itemId: 'gzq6ngp2w9',
		claudeSession: '11111111-1111-4111-8111-111111111111'
	});
	expect(args).toContain('--strict-mcp-config');
	expect(disallowedToolsOf(args)).toEqual(
		expect.arrayContaining(['mcp__claude-artifacts__*', 'mcp__claude_ai_Claude_Docs__*'])
	);

	const command = await trackerManagedProviderCommand(
		{ native },
		sonnetRequest,
		'/brief.md',
		'darwin'
	);
	expect(command).toBeDefined();
	expect(command!.argv).toContain('--strict-mcp-config');
	expect(disallowedToolsOf(command!.argv)).toEqual(
		expect.arrayContaining(['mcp__claude-artifacts__*', 'mcp__claude_ai_Claude_Docs__*'])
	);

	const resumed = resumedProviderCommand(command!, sonnetRequest, {
		session: '11111111-1111-4111-8111-111111111111',
		briefPath: '/brief.md'
	});
	expect(resumed.argv).toContain('--strict-mcp-config');
	expect(disallowedToolsOf(resumed.argv)).toEqual(
		expect.arrayContaining(['mcp__claude-artifacts__*', 'mcp__claude_ai_Claude_Docs__*'])
	);
});

test('egress-restricted tracker Claude sessions merge web and artifact connector denials into one flag', () => {
	const policy = trackerEgressPolicy({ trackerHosts: ['hub.example.com'] });
	const args = claudeSessionArguments(
		'claude-sonnet-5-5',
		{
			prompt: 'Read your brief',
			itemId: 'gzq6ngp2w9',
			claudeSession: '11111111-1111-4111-8111-111111111111'
		},
		policy
	);
	expect(args.filter((flag) => flag === '--disallowedTools')).toHaveLength(1);
	expect(args).toContain('--strict-mcp-config');
	expect(disallowedToolsOf(args)).toEqual(
		expect.arrayContaining([
			'WebFetch',
			'WebSearch',
			'mcp__claude-artifacts__*',
			'mcp__claude_ai_Claude_Docs__*'
		])
	);
});

test('design canvas guide and shared tracker instructions forbid publishing artifact pages or opening browser tabs', () => {
	const guideText = [...designCanvasGuide.rules, ...designCanvasGuide.antiPatterns].join('\n');
	expect(guideText).toMatch(/claude\.ai artifact/i);
	expect(guideText).toMatch(/never open/i);
	expect(trackerInstructionsBlock).toMatch(/claude\.ai artifact/i);
	expect(trackerInstructionsBlock).toMatch(/Project Reports are OFF/i);
	expect(trackerInstructionsBlock).toMatch(/never open tabs/i);
});

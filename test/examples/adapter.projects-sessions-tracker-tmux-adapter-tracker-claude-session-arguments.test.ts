import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { claudeSessionArguments } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerClaudeSessionArguments';
import type { TrackerNativeLaunch } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher.types';

const UNIT_ID = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-claude-session-arguments';
const SYMBOL = 'claudeSessionArguments';
const DEFAULT_SETTINGS = JSON.stringify({ availableModels: ['opus', 'sonnet', 'haiku'] });

function recordState(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

function settingsOf(args: string[]): unknown {
	return JSON.parse(args[args.indexOf('--settings') + 1]);
}

test('plain run with a session name and id gets remote control and a fixed id', () => {
	const launch: TrackerNativeLaunch = {
		prompt: 'p',
		itemId: 'i',
		sessionName: 'Run A',
		claudeSession: 'uuid-1'
	};
	const args = claudeSessionArguments('opus', launch);
	expect(args).toEqual([
		'--dangerously-skip-permissions',
		'--remote-control',
		'Run A',
		'--session-id',
		'uuid-1',
		'--settings',
		DEFAULT_SETTINGS
	]);
	recordState('plain-with-session', [
		{ name: 'named run with session id', input: { model: 'opus', launch }, output: args }
	]);
});

test('plain run without name or session id omits those flags', () => {
	const launch: TrackerNativeLaunch = { prompt: 'p', itemId: 'i' };
	const args = claudeSessionArguments('sonnet', launch);
	expect(args).toEqual(['--dangerously-skip-permissions', '--settings', DEFAULT_SETTINGS]);
	recordState('plain-minimal', [
		{ name: 'minimal sonnet run', input: { model: 'sonnet', launch }, output: args }
	]);
});

test('fable run adds fable to available models case-insensitively', () => {
	const launch: TrackerNativeLaunch = { prompt: 'p', itemId: 'i' };
	const args = claudeSessionArguments('claude-Fable-1', launch);
	expect(settingsOf(args)).toEqual({ availableModels: ['opus', 'sonnet', 'haiku', 'fable'] });
	recordState('fable-model', [
		{
			name: 'fable model lists fable',
			input: { model: 'claude-Fable-1' },
			output: settingsOf(args)
		}
	]);
});

test('egress run merges model limit into sandbox settings with no remote channel', () => {
	const launch: TrackerNativeLaunch = {
		prompt: 'p',
		itemId: 'i',
		sessionName: 'Run A',
		claudeSession: 'uuid-1'
	};
	const egress = { hosts: ['example.com'] };
	const args = claudeSessionArguments('opus', launch, egress);
	expect(args).toEqual([
		'--settings',
		args[1],
		'--strict-mcp-config',
		'--disallowedTools',
		'WebFetch,WebSearch',
		'--dangerously-skip-permissions',
		'--session-id',
		'uuid-1'
	]);
	expect(settingsOf(args)).toEqual({
		sandbox: {
			enabled: true,
			autoAllowBashIfSandboxed: true,
			allowUnsandboxedCommands: false,
			network: { allowedDomains: ['example.com'] }
		},
		availableModels: ['opus', 'sonnet', 'haiku']
	});
	expect(args).not.toContain('--remote-control');
	recordState('egress', [
		{
			name: 'egress run has sandbox and no remote',
			input: { model: 'opus', launch, egress },
			output: args
		}
	]);
});

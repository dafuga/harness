import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { claudeSessionArguments } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerClaudeSessionArguments';

const unit = {
	unitId: 'adapter.projects-sessions-tracker-tmux-adapter-tracker-claude-session-arguments',
	symbol: 'claudeSessionArguments'
};

const settingsModels = '{"availableModels":["opus","sonnet","haiku"]}';

test('plain-with-session: remote control, fixed session id and model list without egress', () => {
	const launch = { prompt: 'p', itemId: 'i', sessionName: 'Run A', claudeSession: 'uuid-1' };
	const output = claudeSessionArguments('opus', launch);
	expect(output).toEqual([
		'--dangerously-skip-permissions',
		'--remote-control',
		'Run A',
		'--session-id',
		'uuid-1',
		'--settings',
		settingsModels
	]);
	recordExampleCases(
		{
			...unit,
			state: 'plain-with-session',
			evidence: 'examples-cases',
			file: 'plain-with-session.json'
		},
		[{ name: 'opus run with name and session id', input: { model: 'opus', launch }, output }]
	);
});

test('plain-minimal: missing name and session id omit their flags', () => {
	const launch = { prompt: 'p', itemId: 'i' };
	const output = claudeSessionArguments('sonnet', launch);
	expect(output).toEqual(['--dangerously-skip-permissions', '--settings', settingsModels]);
	recordExampleCases(
		{
			...unit,
			state: 'plain-minimal',
			evidence: 'examples-cases',
			file: 'plain-minimal.json'
		},
		[{ name: 'sonnet run with no name or session id', input: { model: 'sonnet', launch }, output }]
	);
});

test('fable-model: a Fable run adds fable to available models case-insensitively', () => {
	const launch = { prompt: 'p', itemId: 'i' };
	const args = claudeSessionArguments('claude-Fable-1', launch);
	const settings = JSON.parse(args[args.indexOf('--settings') + 1]) as {
		availableModels: string[];
	};
	expect(settings.availableModels).toEqual(['opus', 'sonnet', 'haiku', 'fable']);
	recordExampleCases(
		{
			...unit,
			state: 'fable-model',
			evidence: 'examples-cases',
			file: 'fable-model.json'
		},
		[
			{
				name: 'mixed-case Fable model adds fable to the model list',
				input: { model: 'claude-Fable-1', launch },
				output: { availableModels: settings.availableModels }
			}
		]
	);
});

test('egress: merges the model limit into sandbox settings and has no remote channel', () => {
	const launch = { prompt: 'p', itemId: 'i', sessionName: 'Run A', claudeSession: 'uuid-1' };
	const egress = { hosts: ['example.com'] };
	const r = claudeSessionArguments('opus', launch, egress);
	expect(r).toEqual([
		'--settings',
		r[1],
		'--strict-mcp-config',
		'--disallowedTools',
		'WebFetch,WebSearch',
		'--dangerously-skip-permissions',
		'--session-id',
		'uuid-1'
	]);
	expect(JSON.parse(r[1])).toEqual({
		sandbox: {
			enabled: true,
			autoAllowBashIfSandboxed: true,
			allowUnsandboxedCommands: false,
			network: { allowedDomains: ['example.com'] }
		},
		availableModels: ['opus', 'sonnet', 'haiku']
	});
	expect(r).not.toContain('--remote-control');
	recordExampleCases(
		{
			...unit,
			state: 'egress',
			evidence: 'examples-cases',
			file: 'egress.json'
		},
		[
			{
				name: 'opus egress run with allowed host',
				input: { model: 'opus', launch, egress },
				output: r
			}
		]
	);
});

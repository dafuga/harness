import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { claudeSessionArguments } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerClaudeSessionArguments';
import type { TrackerNativeLaunch } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher.types';

const unitId = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-claude-session-arguments';
const symbol = 'claudeSessionArguments';

test('Names the session and fixes its id without an egress policy', () => {
	const launch: TrackerNativeLaunch = {
		prompt: 'Run the QA pass.',
		itemId: 'item-example',
		sessionName: 'qa-run',
		claudeSession: 'sess-1'
	};
	const output = claudeSessionArguments('claude-opus', launch);
	expect(output).toEqual([
		'--dangerously-skip-permissions',
		'--remote-control',
		'qa-run',
		'--session-id',
		'sess-1',
		'--settings',
		'{"availableModels":["opus","sonnet","haiku"]}'
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'names-session-and-fixes-session-id',
			evidence: 'examples-cases',
			file: 'names-session-and-fixes-session-id.json'
		},
		[
			{
				name: 'named session with fixed id on an opus run',
				input: { model: 'claude-opus', launch },
				output
			}
		]
	);
});

test('Allows switching to Fable only when the run is on Fable', () => {
	const launch: TrackerNativeLaunch = { prompt: 'Summarize the change.', itemId: 'item-example' };
	const output = claudeSessionArguments('Fable-1', launch);
	expect(output).toEqual([
		'--dangerously-skip-permissions',
		'--settings',
		'{"availableModels":["opus","sonnet","haiku","fable"]}'
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'fable-model-allows-fable-switch',
			evidence: 'examples-cases',
			file: 'fable-model-allows-fable-switch.json'
		},
		[
			{
				name: 'fable run without a session name or id',
				input: { model: 'Fable-1', launch },
				output
			}
		]
	);
});

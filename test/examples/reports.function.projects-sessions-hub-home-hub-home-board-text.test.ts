import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	boardComputerName,
	boardModel,
	emptyColumn
} from '../../packages/reports/src/components/projects-sessions/hub-home/hubHomeBoardText';

test('Reads a Claude model id as family and version', () => {
	const opus = boardModel('claude-opus-5-5:high');
	const haiku = boardModel('claude-haiku-4');
	expect(opus).toBe('Opus 5.5');
	expect(haiku).toBe('Haiku 4');
	recordExampleCases(
		{
			unitId: 'reports.function.projects-sessions-hub-home-hub-home-board-text',
			symbol: 'boardModel',
			state: 'reads-a-claude-model-id-as-family-and-version',
			evidence: 'examples-cases',
			file: 'reads-a-claude-model-id-as-family-and-version.json'
		},
		[
			{
				name: 'Claude model ids with a suffix and without one',
				input: { models: ['claude-opus-5-5:high', 'claude-haiku-4'] },
				output: { opus, haiku }
			}
		]
	);
});

test('Reads a GPT model id as family and version', () => {
	const gpt = boardModel('gpt-5.1-sol');
	const bare = boardModel('luna');
	expect(gpt).toBe('Sol 5.1');
	expect(bare).toBe('Luna');
	recordExampleCases(
		{
			unitId: 'reports.function.projects-sessions-hub-home-hub-home-board-text',
			symbol: 'boardModel',
			state: 'reads-a-gpt-model-id-as-family-and-version',
			evidence: 'examples-cases',
			file: 'reads-a-gpt-model-id-as-family-and-version.json'
		},
		[
			{
				name: 'GPT model id and bare family',
				input: { models: ['gpt-5.1-sol', 'luna'] },
				output: { gpt, bare }
			}
		]
	);
});

test('Keeps an unknown model and null', () => {
	const unknown = boardModel('llama-3:fast');
	const missing = boardModel(null);
	const empty = boardModel('');
	expect(unknown).toBe('llama-3');
	expect(missing).toBeNull();
	expect(empty).toBeNull();
	recordExampleCases(
		{
			unitId: 'reports.function.projects-sessions-hub-home-hub-home-board-text',
			symbol: 'boardModel',
			state: 'keeps-an-unknown-model-and-null',
			evidence: 'examples-cases',
			file: 'keeps-an-unknown-model-and-null.json'
		},
		[
			{
				name: 'unknown id, null and empty model values',
				input: { models: ['llama-3:fast', null, ''] },
				output: { unknown, missing, empty }
			}
		]
	);
});

test('Names known computers and empty columns', () => {
	const box = boardComputerName('grok-box');
	const other = boardComputerName('other-host');
	const needs = emptyColumn('needs', '');
	const todo = emptyColumn('todo', '');
	const filtered = emptyColumn('todo', 'x');
	expect(box).toBe('Box');
	expect(other).toBe('other-host');
	expect(needs).toBe('Nothing needs you');
	expect(todo).toBe('Nothing here');
	expect(filtered).toBe('No matching tasks');
	recordExampleCases(
		{
			unitId: 'reports.function.projects-sessions-hub-home-hub-home-board-text',
			symbol: 'boardModel',
			state: 'names-known-computers-and-empty-columns',
			evidence: 'examples-cases',
			file: 'names-known-computers-and-empty-columns.json'
		},
		[
			{
				name: 'known and unknown computer labels',
				input: { names: ['grok-box', 'other-host'] },
				output: { box, other }
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'reports.function.projects-sessions-hub-home-hub-home-board-text',
			symbol: 'boardModel',
			state: 'names-known-computers-and-empty-columns',
			evidence: 'examples-cases',
			file: 'names-known-computers-and-empty-columns.json'
		},
		[
			{
				name: 'needs and todo columns with and without a search',
				input: {
					columns: [
						['needs', ''],
						['todo', ''],
						['todo', 'x']
					]
				},
				output: { needs, todo, filtered }
			}
		]
	);
});

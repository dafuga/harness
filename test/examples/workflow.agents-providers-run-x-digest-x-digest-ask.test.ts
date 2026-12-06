import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { xDigestAsk } from '../../src/workflows/agents-providers/run-x-digest/xDigestAsk';

const tracker = { item: 'abc123', command: 'tracker' };
const question = 'Sign in to X';
const expectedArgs = [
	'flag',
	'abc123',
	'Sign in to X',
	'--option',
	'Done, or I will do it=Harness reads again at the next run or when asked',
	'--option',
	'Pause the X digest=The daily 08:00 run is turned off',
	'--recommend',
	'1'
];

test('Flags the tracker item with the question and two choices', async () => {
	const execute = vi.fn(async () => {});
	const output = await xDigestAsk(tracker, execute)(question);
	expect(execute).toHaveBeenCalledTimes(1);
	expect(execute).toHaveBeenCalledWith('tracker', expectedArgs);
	expect(output).toBeUndefined();
	recordExampleCases(
		{
			unitId: 'workflow.agents-providers-run-x-digest-x-digest-ask',
			symbol: 'xDigestAsk',
			state: 'flags-question-with-two-options',
			evidence: 'examples-cases',
			file: 'flags-question-with-two-options.json'
		},
		[
			{
				name: 'tracker flag command receives the question and two recommended options',
				input: { tracker, question },
				output: { returned: output !== undefined }
			}
		]
	);
});

test('Rejects when the tracker command fails', async () => {
	const execute = vi.fn(async (): Promise<void> => {
		throw new Error('tracker down');
	});
	const ask = xDigestAsk(tracker, execute);
	const observed = await ask('q').then(
		() => 'resolved',
		(error: unknown) => (error instanceof Error ? error.message : String(error))
	);
	expect(observed).toBe('tracker down');
	expect(execute).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'workflow.agents-providers-run-x-digest-x-digest-ask',
			symbol: 'xDigestAsk',
			state: 'command-failure-propagates',
			evidence: 'examples-cases',
			file: 'command-failure-propagates.json'
		},
		[
			{
				name: 'failing tracker command rejects the returned question function',
				input: { tracker, question: 'q' },
				error: { message: observed }
			}
		]
	);
});

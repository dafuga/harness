import { describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { structuredDesignCall } from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import type { TaskRunInput } from '../../../src/repositories/agents-providers/ModuleTaskRepository.types';

const mocked = vi.hoisted(() => ({ taskProcess: vi.fn() }));
vi.mock('../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess', () => ({
	taskProcess: mocked.taskProcess,
	parsePositiveIntegerEnvironmentValue: (_v: string | undefined, fallback: number) => fallback
}));

test('structuredDesignCall preserves costUsd and budgetExhausted on error_max_budget_usd', async () => {
	mocked.taskProcess.mockResolvedValueOnce({
		code: 0,
		stop: undefined,
		stdout: [
			JSON.stringify({ type: 'system', subtype: 'init', model: 'claude-haiku-5-5' }),
			JSON.stringify({
				type: 'result',
				subtype: 'error_max_budget_usd',
				is_error: false,
				total_cost_usd: 0.72,
				modelUsage: { 'claude-haiku-5-5': {} }
			})
		].join('\n')
	});

	let caught: unknown;
	try {
		await structuredDesignCall('/tmp', {
			model: 'claude-haiku-5-5',
			effort: 'high',
			budget: 0.7,
			schema: z.object({ title: z.string() }),
			prompt: 'Draw',
			signal: new AbortController().signal
		});
	} catch (error) {
		caught = error;
	}
	expect(caught).toBeInstanceOf(Error);
	expect((caught as Error).message).toBe(
		'Claude did not produce a structured result (error_max_budget_usd).'
	);
	expect(caught).toMatchObject({ costUsd: 0.72, budgetExhausted: true });
});

/**
 * The CLI's stream events as `claude -p --include-partial-messages` printed them on dcnuc3, 7 Dec;
 * no request was retried then, so the retry event is as the CLI's SDK types give it.
 */
const init = { type: 'system', subtype: 'init', model: 'claude-haiku-5-5' };
const asking = { type: 'system', subtype: 'status', status: 'requesting' };
const retry = { type: 'system', subtype: 'api_retry', attempt: 1, error_status: 529 };
const stream = (event: object) => ({ type: 'stream_event', event });
const begun = stream({ type: 'message_start', message: { usage: { input_tokens: 1976 } } });
const block = (type: string) => stream({ type: 'content_block_start', content_block: { type } });
const thought = (tokens: number) => ({
	...{ type: 'system', subtype: 'thinking_tokens' },
	...{ estimated_tokens: tokens, estimated_tokens_delta: 250 }
});

/**
 * A call the fake runner admits at once and ends only at its limit, with what its CLI printed by
 * then and, when given, how long that CLI had printed nothing.
 */
async function stoppedAtLimit(printed: object[], quietMs?: number) {
	mocked.taskProcess.mockImplementationOnce(
		async (
			_command: string[],
			input: TaskRunInput,
			admitted: (queued: TaskRunInput) => TaskRunInput
		) => {
			const { signal } = admitted(input);
			await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
			const stdout = printed.map((line) => JSON.stringify(line)).join('\n');
			return {
				code: 1,
				stop: 'interrupted',
				stdout,
				...(quietMs === undefined ? {} : { quietMs })
			};
		}
	);
	const review = {
		model: 'claude-haiku-5-5',
		effort: 'max',
		budget: 0.5,
		prompt: 'Judge the pair.'
	};
	const call = structuredDesignCall('/tmp', { ...review, schema: z.object({}), limitMs: 1000 });
	return call.then(
		() => 'answered',
		(error: Error) => error.message
	);
}

/**
 * #1363: two eye reviews of SegmentedControl were stopped at 150 s in a build and nothing told a
 * long thought from a call that never got going. Alone the same review thought 8476 and 10832
 * tokens (42 s and 54 s) before a 180-token answer; 150 s is about 31000 tokens at that speed.
 */
describe('a call stopped at its limit says how far it had got', () => {
	const past = 'Claude ran past the call limit (1 s)';

	test('still thinking: how many tokens it had thought, and that no answer was begun', async () => {
		const printed = [init, asking, begun, block('thinking'), thought(250), thought(31400)];
		expect(await stoppedAtLimit(printed)).toBe(
			`${past}: it was still thinking, about 31400 tokens in.`
		);
	});

	test('still thinking: whether tokens were still arriving, or for how long none had', async () => {
		// #1444: a page's review cut 32,300 tokens into a thought at its usual 215 tokens a second
		// read like #1363's stream that stood still 2 to 5 s into the call, 650 tokens in. How long
		// the CLI had printed nothing when it was stopped tells the two apart.
		const thinking = [init, asking, begun, block('thinking'), thought(250)];
		expect(await stoppedAtLimit([...thinking, thought(32300)], 900)).toBe(
			`${past}: it was still thinking, about 32300 tokens in, and tokens were still arriving.`
		);
		expect(await stoppedAtLimit([...thinking, thought(650)], 146_200)).toBe(
			`${past}: it was still thinking, about 650 tokens in, but none had arrived for the last 146 s.`
		);
	});

	test('its answer begun: after how much thought', async () => {
		const printed = [init, asking, begun, block('thinking'), thought(9000), block('tool_use')];
		expect(await stoppedAtLimit(printed)).toBe(
			`${past}: it had begun its answer after about 9000 tokens of thought.`
		);
	});

	test('nothing from the model yet: the retries of its request are counted', async () => {
		expect(await stoppedAtLimit([init, asking, retry, retry])).toBe(
			`${past}: the model had sent nothing yet, after 2 retries of its request.`
		);
		expect(await stoppedAtLimit([init, asking])).toBe(`${past}: the model had sent nothing yet.`);
	});

	test('a later request of the same call is named, and a CLI that printed nothing', async () => {
		const again = [init, begun, block('thinking'), thought(4000), begun, block('thinking')];
		expect(await stoppedAtLimit([...again, thought(4200)])).toBe(
			`${past}: it was still thinking, about 4200 tokens in, in its model request 2.`
		);
		expect(await stoppedAtLimit([])).toBe(`${past}: its CLI had printed nothing.`);
		expect(await stoppedAtLimit([...again, thought(4200)], 31_000)).toBe(
			`${past}: it was still thinking, about 4200 tokens in, in its model request 2, but none had arrived for the last 31 s.`
		);
	});
});

test('a call that answered says how much it thought, by its CLI’s own count', async () => {
	const usage = { input_tokens: 1976, output_tokens: 9180 };
	const answer = { type: 'result', structured_output: { title: 'Lists' }, total_cost_usd: 0.04 };
	const said = { ...answer, usage, modelUsage: { 'claude-haiku-5-5': {} } };
	const run = (printed: object[]) => {
		const stdout = [init, ...printed, said].map((line) => JSON.stringify(line)).join('\n');
		mocked.taskProcess.mockResolvedValueOnce({ code: 0, stop: undefined, stdout });
		const asked = { model: 'claude-haiku-5-5', effort: 'max', budget: 0.5, prompt: 'Draw' };
		return structuredDesignCall('/tmp', { ...asked, schema: z.object({ title: z.string() }) });
	};
	// Two model requests of one call: 4,000 tokens of thought, then 5,000 more.
	const twice = [begun, thought(250), thought(4000), begun, thought(5000)];
	expect(await run(twice)).toMatchObject({ costUsd: 0.04, thoughtTokens: 9000 });
	// A CLI that printed no count: nothing is made up.
	expect(await run([begun])).not.toMatchObject({ thoughtTokens: expect.any(Number) });
});

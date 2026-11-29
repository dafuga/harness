/**
 * Examples for trackerTmuxWindows. Each state injects a command stub in place of tmux, so the
 * unit reads only the synthetic socket listings declared in that state.
 */
import { test, vi } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { trackerTmuxWindows } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerTmuxWindows';

const unitId = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-tmux-windows';
const listArgs = ['-u', 'list-windows', '-a', '-F', '#{session_name}\t#{window_name}'];

function record(state: string, name: string, input: unknown, output: unknown): void {
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerTmuxWindows',
			evidence: 'examples-cases',
			state,
			file: `${state}.json`
		},
		[{ name, input, output }]
	);
}

test('Lists session and window names from every reachable socket', async () => {
	const listings = {
		a: { code: 0, stdout: 'main\tshell\nwork\tvim\n' },
		b: { code: 1, stdout: 'main\tignored' }
	};
	const command = vi.fn(async (socket: string) => (socket === 'a' ? listings.a : listings.b));
	const windows = await trackerTmuxWindows(['a', 'b'], command);
	expect(windows).toEqual([
		{ session: 'main', window: 'shell' },
		{ session: 'work', window: 'vim' }
	]);
	expect(command.mock.calls[0]).toEqual(['a', listArgs]);
	record(
		'lists-session-and-window-names',
		'socket a lists two windows, socket b fails',
		{ sockets: ['a', 'b'], listings },
		windows
	);
});

test('Skips lines without a tab but keeps an empty window name', async () => {
	const listing = { code: 0, stdout: 'solo\nmain\t\n' };
	const command = vi.fn(async () => listing);
	const windows = await trackerTmuxWindows(['a'], command);
	expect(windows).toEqual([{ session: 'main', window: '' }]);
	record(
		'skips-lines-without-tab-keeps-empty-window',
		'line without a tab, then a line with an empty window',
		{ sockets: ['a'], listing },
		windows
	);
});

test('Returns no windows and runs nothing for no sockets', async () => {
	const command = vi.fn(async () => ({ code: 0, stdout: 'main\tshell\n' }));
	const windows = await trackerTmuxWindows([], command);
	expect(windows).toEqual([]);
	expect(command.mock.calls).toEqual([]);
	record('no-sockets-runs-nothing', 'no sockets configured', { sockets: [] }, windows);
});

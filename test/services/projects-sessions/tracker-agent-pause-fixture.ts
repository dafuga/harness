import { vi } from 'vitest';
import type { AgentPauseHost } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/agentPause.types';
import { namesMergeOwner } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/agentPauseRun';
import { agentPauseTransition } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/agentPauseTransition';
import { trackerClaudeSessionId } from '../../../src/utils/projects-sessions/trackerClaudeSessionId';
import { createSpokeJournal } from './tracker-spoke-sync/trackerSpokeFixture';

export const token = 'a'.repeat(64);
export const item = 'abc123';
export const tmux = `auto-${item}-r7`;
import type { AgentPauseOptions } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/agentPause.types';
const rule = '─'.repeat(20);
const screen = (working: boolean) =>
	['', rule, '❯ ', rule, `⏵⏵ bypass permissions on${working ? ' · esc to interrupt' : ''}`].join(
		'\n'
	);

/** The fake pane of that session, working or idle. */
function fakePane(working: boolean) {
	return {
		id: '%1',
		pid: 10,
		raw: '',
		socket: 'default',
		pane: {
			name: tmux,
			key: 'pane-1',
			live: true,
			ready: true,
			readable: true,
			attached: false,
			x: 2,
			y: 2,
			screen: screen(working),
			createdAt: 0,
			activity: 0,
			runnerSocket: true
		}
	};
}

/** What the fake computer currently shows, and the conversation record written so far. */
function fakeWorld(clock: () => number) {
	const world = {
		working: true,
		gone: false,
		unknown: false,
		marks: [] as number[],
		brief: 'Do the work.',
		command: '',
		records: [] as object[],
		onInterrupt: true,
		/** How many next looks find a screen that could not be captured. */
		blankLooks: 0
	};
	const record = (type: 'user' | 'assistant', content: unknown, stop?: string) =>
		world.records.push({
			type,
			uuid: String(world.records.length),
			timestamp: new Date(clock()).toISOString(),
			message: { content, ...(stop && { stop_reason: stop }) }
		});
	const call = () => record('assistant', [{ type: 'tool_use', id: 't' }]);
	const answer = () => record('user', [{ type: 'tool_result', tool_use_id: 't' }]);
	call();
	answer();
	return { world, record, call };
}

/** The fake computer: its tmux server, process table and records. */
function fakeHost(
	{ world, record }: ReturnType<typeof fakeWorld>,
	sleep: (milliseconds: number) => void,
	now: () => number
): AgentPauseHost {
	return {
		pane: async () => {
			if (world.gone) return 'gone';
			const found = fakePane(world.working);
			if (world.blankLooks && (world.blankLooks -= 1) >= 0)
				(found.pane as { screen: string | null }).screen = null;
			return found;
		},
		processes: async () =>
			world.unknown
				? undefined
				: [
						{ pid: 10, tty: 'ttys0', ppid: 1, args: '/bin/sh launch.sh' },
						{
							pid: 11,
							tty: 'ttys0',
							ppid: 10,
							args: `claude --session-id ${trackerClaudeSessionId(token)}`
						},
						...(world.command ? [{ pid: 12, tty: 'ttys0', ppid: 11, args: world.command }] : [])
					],
		transcript: async () => world.records.map((line) => JSON.stringify(line)),
		attempt: () => ({ marks: world.marks, brief: world.brief }),
		interrupt: vi.fn(async () => {
			if (world.onInterrupt) {
				world.working = false;
				record('user', [{ type: 'text', text: '[Request interrupted by user]' }]);
			}
			return true;
		}),
		send: vi.fn(async (_target, _run, message) => {
			world.working = true;
			record('user', message);
		}),
		now,
		sleep: async (milliseconds) => sleep(milliseconds)
	};
}

/** One managed Claude session on a fake computer, idle between two tool calls. */
export function fixture(run: Record<string, unknown> = {}) {
	let now = Date.now();
	const state = fakeWorld(() => now);
	const { world, record, call } = state;
	const host = fakeHost(
		state,
		(milliseconds) => (now += milliseconds),
		() => now
	);
	const store = createSpokeJournal();
	const notes: string[] = [];
	const row = {
		...{ id: 7, item_id: item, started_at: 100, state: 'running', cli: 'claude' },
		...{ tmux, session_id: token, project: 'demo', ended_at: null },
		...run
	};
	const options: AgentPauseOptions = {
		store,
		host,
		runs: { activeLocal: () => [row] as never },
		note: (_item, text) => void notes.push(text),
		mergeOwner: (agent, brief) => namesMergeOwner(brief, agent)
	};
	const transition = agentPauseTransition(options);
	const target = { id: 7, itemId: item, startedAt: 100 };
	const act = (action: 'pause' | 'resume') =>
		transition(
			{ action } as never,
			{ ...target, expected: action === 'pause' ? 'running' : 'paused' },
			new AbortController().signal
		);
	return { world, host, store, notes, row, transition, act, record, call, options };
}

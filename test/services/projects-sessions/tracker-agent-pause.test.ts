import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { liveTrackerRunMarks } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/agentPauseFiles';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { agentStepState } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/agentStepState';
import { resumeMessage } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/agentResume';
import { guardPausedRuns } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/guardPausedRuns';
import {
	awakeScan,
	forgetEndedRuns,
	pausedHostEvent,
	pausedRuns
} from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/pausedRuns';
import { trackerAgentControl } from '../../../src/services/projects-sessions/tracker-node-service/trackerAgentControl';
import { fixtureNode, fixtureSecret } from './tracker-spoke-sync/trackerSpokeFixture';
import { fixture, item, tmux } from './tracker-agent-pause-fixture';
import { agentProcesses } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/agentProcesses';
import { paneBackgroundWork } from '../../../src/services/projects-sessions/watchdog-pane-service/paneBackgroundWork';
import type { WatchdogPane } from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import { releaseWorkingRuns } from '../../../src/services/projects-sessions/tracker-node-service/agent-pause/agentResume';
import { codexComposer } from '../../../src/services/projects-sessions/watchdog-pane-service/codexPaneComposer';

it('pauses between two steps and resumes with the one fixed sentence', async () => {
	const { act, host, store } = fixture();
	expect(await act('pause')).toBe('paused');
	expect(host.interrupt).toHaveBeenCalledOnce();
	expect(pausedRuns(store)[7]?.phase).toBe('paused');
	expect(await act('resume')).toBe('running');
	expect(vi.mocked(host.send).mock.calls[0]?.[2]).toBe(resumeMessage);
	expect(pausedRuns(store)).toEqual({});
});

it.each([
	['Chief of Staff', { tmux: 'cos' }, {}, 'Chief of Staff'],
	['a session the tracker did not start', { tmux: 'abc123-hand' }, {}, 'did not start'],
	['an agent with no step signal', { cli: 'gemini' }, {}, 'cannot be determined'],
	['a deploy or merge mark', {}, { marks: [99] }, 'deploying or merging'],
	['the merge owner', {}, { brief: 'You are the merge owner.' }, 'merge owner'],
	['a git push', {}, { command: 'git -C /tmp push origin x' }, 'git push'],
	['a gh merge', {}, { command: '/bin/zsh -c gh pr merge 4' }, 'git push'],
	['a deploy command', {}, { command: 'node wrangler pages deploy' }, 'git push'],
	['unknown processes', {}, { unknown: true }, 'could not be determined']
])('refuses %s', async (_name, run, world, reason) => {
	const client = fixture(run);
	Object.assign(client.world, world);
	expect(await client.act('pause')).toBeUndefined();
	expect(client.notes.join()).toContain(reason);
	expect(client.host.interrupt).not.toHaveBeenCalled();
	expect(pausedRuns(client.store)).toEqual({});
});

it('looks again when a repainting screen could not be captured', async () => {
	const client = fixture();
	client.world.blankLooks = 3;
	expect(await client.act('pause')).toBe('paused');
});

it('interrupts nothing while a step does not finish', async () => {
	const client = fixture();
	client.call();
	expect(await client.act('pause')).toBeUndefined();
	expect(client.notes.join()).toContain('failed: still busy');
	expect(client.host.interrupt).not.toHaveBeenCalled();
});

it('is not paused unless the agent is seen standing still', async () => {
	const client = fixture();
	client.world.onInterrupt = false;
	expect(await client.act('pause')).toBeUndefined();
	expect(client.host.interrupt).toHaveBeenCalledOnce();
	expect(pausedRuns(client.store)).toEqual({});
});

it('sees an idle Codex input line that is framed by rules', () => {
	const rule = '─'.repeat(40);
	const screen = [rule, '› ', rule, '  GPT-6-Luna medium · ~/work', '  ? for shortcuts'];
	expect(codexComposer(screen, 1)).toEqual({ row: 1, draft: '' });
});

it('takes the mark off a paused run that is working again', async () => {
	const client = fixture();
	await client.act('pause');
	await releaseWorkingRuns(client.options, new AbortController().signal);
	expect(Object.keys(pausedRuns(client.store))).toEqual(['7']);
	client.record('user', 'Someone typed in the session.');
	await releaseWorkingRuns(client.options, new AbortController().signal);
	expect(pausedRuns(client.store)).toEqual({});
	expect(client.notes.join()).toContain('working again');
});

it('counts a command Codex left running in the background', () => {
	const rows = (tty: string) => [
		{ pid: 1, ppid: 0, tty: 'ttys0', args: 'codex token/brief.md' },
		{ pid: 2, ppid: 1, tty, args: 'sleep 97' }
	];
	const run = { cli: 'codex', marker: 'token/brief.md' } as const;
	expect(agentProcesses(rows('??'), 1, run)?.commands).toBe(true);
	expect(agentProcesses(rows('ttys0'), 1, run)?.commands).toBe(false);
	const screen = '◦ Working (1m • esc to interrupt) · 1 background terminal running · /ps\n\n› ';
	expect(paneBackgroundWork({ screen, y: 2 } as WatchdogPane)).toBe(true);
});

it('reads a Codex record: running, between two steps, ended', () => {
	const line = (type: string, payload: object) =>
		JSON.stringify({ type, timestamp: new Date(0).toISOString(), payload });
	const call = line('response_item', { type: 'custom_tool_call', call_id: 'c' });
	const done = line('response_item', { type: 'custom_tool_call_output', call_id: 'c' });
	const count = line('event_msg', { type: 'token_count' });
	const state = (lines: string[]) => agentStepState('codex', lines)?.state;
	expect(state([call, count])).toBe('tool-running');
	expect(state([call, done, count])).toBe('boundary');
	expect(state([call, done, line('response_item', { type: 'reasoning' })])).toBe('generating');
	const aborted = line('event_msg', { type: 'turn_aborted' });
	const developer = line('response_item', { type: 'message', role: 'developer' });
	expect(state([call, aborted, developer])).toBe('ended');
	expect(state([call, aborted, line('event_msg', { type: 'task_started' })])).toBe('generating');
	expect(state([call, '{"half'])).toBeUndefined();
});

it('acts once for the same request and refuses an old position', async () => {
	const client = fixture();
	const command = {
		...{ actor: 'owner', project: 'demo', requestId: 'one', host: fixtureNode },
		...{ run: '7', itemId: item, startedAt: 100, action: 'pause', position: 5 }
	};
	const commands = [command];
	const results: { status: string }[] = [];
	const auth = new TrackerSyncAuthService(fixtureSecret);
	const transition = vi.fn(client.transition);
	const poll = trackerAgentControl({
		store: client.store,
		runs: { activeLocal: () => [client.row] as never },
		transition,
		link: {
			nodeScoped: true,
			secret: fixtureSecret,
			async transport(request) {
				if (!request.pathAndQuery.endsWith('/poll')) {
					results.push(JSON.parse(String(request.body)));
					return { accepted: true };
				}
				const body = JSON.stringify([fixtureNode, request.body, commands]);
				const signed = { method: 'RESPONSE', pathAndQuery: request.pathAndQuery, body };
				return { commands, signature: auth.authorizationHeader(signed) };
			}
		}
	});
	const tick = () => poll(new AbortController().signal);
	await tick();
	await tick();
	commands[0] = { ...command, requestId: 'two', action: 'resume', position: 4 };
	await tick();
	expect(transition).toHaveBeenCalledOnce();
	expect(results.map(({ status }) => status)).toEqual(['applied', 'applied', 'failed']);
});

it('leaves a paused session alone: no watcher sees it and nothing is typed or closed', async () => {
	const { act, store } = fixture();
	await act('pause');
	const scan = { panes: [{ name: tmux }, { name: 'other' }], runs: [{ id: 7 }, { id: 8 }] };
	expect(awakeScan(store, scan as never)).toEqual({
		panes: [{ name: 'other' }],
		runs: [{ id: 8 }]
	});
	const port = { nudge: vi.fn(), deliver: vi.fn(), close: vi.fn(), send: vi.fn(), scan: vi.fn() };
	const guarded = guardPausedRuns(port, store);
	const signal = new AbortController().signal;
	expect(await guarded.nudge({ pane: { name: tmux } } as never, signal)).toBe(false);
	expect(await guarded.close?.({ pane: { name: tmux } } as never, signal)).toBe(false);
	expect(await guarded.deliver?.({ session: tmux } as never, signal)).toBe('busy');
	expect([port.nudge, port.close, port.deliver].flatMap((call) => call.mock.calls)).toEqual([]);
});

it('answers failed when the session is gone and starts nothing', async () => {
	const client = fixture();
	await client.act('pause');
	client.world.gone = true;
	expect(await client.act('resume')).toBeUndefined();
	expect(client.notes.at(-1)).toContain('session is gone');
	expect(client.host.send).not.toHaveBeenCalled();
	const lost = { type: 'monitor', session: 'lost' };
	expect(pausedHostEvent(client.store, { id: 7, done: false }, lost)).toBeUndefined();
	forgetEndedRuns(client.store, new Set());
	expect(pausedRuns(client.store)).toEqual({});
});

it('does not count a mark left behind by a dead process', () => {
	const attempt = mkdtempSync(join(tmpdir(), 'run-mark-'));
	try {
		mkdirSync(join(attempt, 'busy'));
		writeFileSync(join(attempt, 'busy', '41-1'), '');
		writeFileSync(join(attempt, 'busy', '42-1'), '');
		expect(liveTrackerRunMarks(attempt, (pid) => pid === 42)).toEqual([42]);
	} finally {
		rmSync(attempt, { recursive: true, force: true });
	}
});

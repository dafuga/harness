import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TrackerCosSupervisorCommand } from '../../../src/commands/projects-sessions/TrackerCosSupervisorCommand';
import type {
	CosConfig,
	CosLaunch,
	CosLifecycle
} from '../../../src/services/projects-sessions/TrackerCosSupervisorService.types';

vi.mock(
	'../../../src/services/projects-sessions/tracker-cos-supervisor/installCosLaunchAgent',
	() => ({
		installCosLaunchAgent: vi.fn()
	})
);

const claude: CosConfig = {
	provider: 'claude',
	model: 'claude-opus-5-5',
	effort: 'high',
	node: 'daniel-primary-mbp'
};
const neon: CosConfig = { ...claude, provider: 'agy', model: 'gemini-4-neon', effort: 'medium' };
const change = ['set', '--provider', 'agy', '--model', neon.model, '--effort', 'medium'];
const context = {
	system: 'system policy',
	instructions: 'CLAUDE.md content',
	handoff: 'HANDOFF.md content',
	skill: 'chief-of-staff skill'
};

beforeEach(() => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
	expect(fetch).not.toHaveBeenCalled();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

function fixture() {
	const events: string[] = [];
	const launches: CosLaunch[] = [];
	let busy = false;
	const state = {
		cos: undefined as CosConfig | undefined,
		active: [{ id: 'old', config: claude }]
	};
	const lifecycle: CosLifecycle = {
		acquire() {
			if (busy) throw Error('busy');
			busy = true;
			return () => {
				busy = false;
			};
		},
		snapshot: () => globalThis.structuredClone(state),
		context: () => ({ ...context }),
		async stop(id) {
			events.push('stop ' + id);
			state.active = state.active.filter((session) => session.id !== id);
		},
		async start(plan) {
			if (state.active.length) throw Error('overlap');
			events.push('start ' + plan.strategy);
			launches.push(plan);
			const id = plan.resume ?? 'session-' + launches.length;
			state.active.push({ id, config: plan.config });
			return id;
		},
		commit(cos) {
			events.push('commit');
			state.cos = cos;
		}
	};
	const run = (...args: string[]) => new TrackerCosSupervisorCommand(lifecycle).run(args);
	return { state, lifecycle, events, launches, run };
}

test('MOCK status defaults to Opus without a write or launch', async () => {
	const { run, events } = fixture();
	expect(await run('status')).toBe(0);
	expect(console.log).toHaveBeenCalledWith(expect.stringContaining(claude.model));
	expect(events).toEqual([]);
});

test('MOCK switches only after stop and resumes Neon with all instructions refreshed', async () => {
	const { run, events, state, launches, lifecycle } = fixture();
	expect(await run(...change)).toBe(0);
	expect(events).toEqual(['stop old', 'start agy-stream', 'commit']);
	expect(state.cos).toEqual(neon);
	lifecycle.context = () => ({ ...context, handoff: 'updated handoff' });
	expect(await run('restart')).toBe(0);
	expect(launches[1]).toMatchObject({ resume: 'session-1', config: neon });
	for (const text of Object.values(lifecycle.context())) expect(launches[1].prompt).toContain(text);
	expect(launches[0].prompt).toContain(context.handoff);
	expect(state.active).toHaveLength(1);
});

test.each(['reset', 'handoff'])(
	'MOCK %s begins a new conversation without slash commands',
	async (action) => {
		const { run, launches } = fixture();
		expect(await run(action)).toBe(0);
		expect(launches[0].strategy).toBe('claude-tmux');
		expect(launches[0].resume).toBeUndefined();
		expect(launches[0].prompt).toContain(context.handoff);
		expect(launches[0].prompt).not.toMatch(/\/(clear|model)/);
	}
);

test.each([
	['--install'],
	['set', '--provider', 'agy'],
	['set', '--node', 'a', '--node', 'b'],
	[...change, '--node', '../bad'],
	['set', '--provider', 'codex', '--model', 'test', '--effort', 'high'],
	['restart', '--model', 'test'],
	['set', '--effort', 'unknown']
])('MOCK rejects invalid input before touching the session %s', async (...args) => {
	const { run, events } = fixture();
	expect(await run(...args)).not.toBe(0);
	expect(events).toEqual([]);
});

test('MOCK refuses a duplicate, a missing handoff and an unconfirmed stop', async () => {
	const { run, events, lifecycle, state } = fixture();
	state.active.push({ id: 'foreign', config: neon });
	expect(await run(...change)).not.toBe(0);
	state.active.pop();
	const read = lifecycle.context;
	lifecycle.context = () => ({ ...context, handoff: '' });
	expect(await run(...change)).not.toBe(0);
	lifecycle.context = read;
	lifecycle.stop = async () => {};
	expect(await run(...change)).not.toBe(0);
	expect(events).toEqual([]);
	expect(state.active[0].id).toBe('old');
});

test('MOCK competing commands share one ownership lock', async () => {
	const { run, events } = fixture();
	expect(await Promise.all([run(...change), run('restart')])).toEqual([0, 1]);
	expect(events).toEqual(['stop old', 'start agy-stream', 'commit']);
});

test('MOCK startup failure restores the old conversation and keeps old settings', async () => {
	const { run, lifecycle, state } = fixture();
	vi.spyOn(lifecycle, 'start').mockRejectedValueOnce(Error('timeout'));
	expect(await run(...change)).toBe(1);
	expect(state.active).toEqual([{ id: 'old', config: claude }]);
	expect(state.cos).toBeUndefined();
	expect(lifecycle.start).toHaveBeenCalledTimes(2);
});

test('MOCK failed persistence stops the replacement before rollback', async () => {
	const { run, lifecycle, state, events } = fixture();
	lifecycle.commit = () => {
		throw Error('write failed');
	};
	expect(await run(...change)).toBe(1);
	expect(events).toEqual(['stop old', 'start agy-stream', 'stop session-1', 'start claude-tmux']);
	expect(state.active).toEqual([{ id: 'old', config: claude }]);
});

test('unbound CLI cannot activate a real provider', async () => {
	expect(await new TrackerCosSupervisorCommand().run(change)).not.toBe(0);
	expect(console.error).toHaveBeenCalledWith(expect.stringContaining('not connected'));
});

test('MOCK verifies the node before committing and rolls back a misdirected launch', async () => {
	const { run, lifecycle, state, events } = fixture();
	const start = lifecycle.start;
	vi.spyOn(lifecycle, 'start').mockImplementationOnce(async (plan) => {
		const id = await start(plan);
		state.active[0].config = { ...plan.config, node: 'wrong-host' };
		return id;
	});
	expect(await run(...change, '--node', 'host-two')).toBe(1);
	expect(events).toEqual(['stop old', 'start agy-stream', 'stop session-1', 'start claude-tmux']);
	expect(state.active).toEqual([{ id: 'old', config: claude }]);
});

test('MOCK does not start a second chief if an unknown session appears during startup', async () => {
	const { run, lifecycle, state, events } = fixture();
	lifecycle.start = async () => {
		state.active.push({ id: 'unknown', config: neon });
		throw Error('timeout');
	};
	expect(await run(...change)).toBe(1);
	expect(events).toEqual(['stop old']);
	expect(console.error).toHaveBeenCalledWith(expect.stringContaining('rollback failed'));
	expect(state.active.map((session) => session.id)).toEqual(['unknown']);
});

test('MOCK a failed rollback stop cannot trigger a second start', async () => {
	const { run, lifecycle, state, launches } = fixture();
	lifecycle.commit = () => {
		throw Error('write failed');
	};
	lifecycle.stop = async (id) => {
		if (id === 'old') state.active = [];
	};
	expect(await run(...change)).toBe(1);
	expect(console.error).toHaveBeenCalledWith(expect.stringContaining('rollback failed'));
	expect(launches).toHaveLength(1);
	expect(state.cos).toBeUndefined();
});

test('MOCK switching back to Claude never resumes a Neon conversation', async () => {
	const { run, launches } = fixture();
	expect(await run(...change)).toBe(0);
	expect(
		await run('set', '--provider', 'claude', '--model', claude.model, '--effort', 'high')
	).toBe(0);
	expect(launches[1]).toMatchObject({ strategy: 'claude-tmux', resume: undefined });
});

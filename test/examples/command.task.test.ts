import { Command } from 'commander';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { beforeEach, test, vi } from 'vitest';
import * as taskCommand from '../../src/cli/program/TaskCommand';
import * as loopState from '../../src/workflows/development-tooling/loop-state/loopState';

const mocks = vi.hoisted(() => ({
	check: vi.fn(),
	readLoop: vi.fn(),
	moduleRegister: vi.fn(),
	orchestrationRegister: vi.fn()
}));
vi.mock('../../src/services/verification-evidence/TaskCompletionService', () => ({
	TaskCompletionService: vi.fn(function () {
		return { check: mocks.check };
	})
}));
vi.mock('../../src/workflows/development-tooling/loop-state/loopState', async (importActual) => ({
	...(await importActual<typeof loopState>()),
	readLoop: mocks.readLoop
}));
vi.mock('../../src/commands/agents-providers/ModuleTaskCommand', () => ({
	ModuleTaskCommand: vi.fn(function () {
		return { register: mocks.moduleRegister };
	})
}));
vi.mock('../../src/commands/agents-providers/TaskOrchestrationCommand', () => ({
	TaskOrchestrationCommand: vi.fn(function () {
		return { register: mocks.orchestrationRegister };
	})
}));

const audit: Parameters<typeof taskCommand.renderTaskAudit>[0] = {
	schemaVersion: 1,
	id: 'audit-1',
	commit: null,
	kind: 'coding',
	goal: 'g',
	task: { plan: null, loop: null, units: [] },
	passed: true,
	checks: [
		{ id: 'c1', passed: true, detail: 'ok' },
		{ id: 'c2', passed: false, detail: 'missing proof' }
	],
	limitation: 'Heuristic only.'
};
const coding = { kind: 'coding', goal: '', plan: undefined, loop: undefined, units: [] };
beforeEach(() => vi.clearAllMocks());

function record(state: string, input: unknown, output: unknown, symbol = 'TaskCommand'): void {
	recordExampleCases(
		{
			unitId: 'command.task',
			symbol,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: state, input, output }]
	);
}
async function run(state: string, flags: object, expected: object): Promise<void> {
	mocks.check.mockResolvedValueOnce(audit);
	const result = await new taskCommand.TaskCommand('/repo').run(flags);
	expect(mocks.check).toHaveBeenCalledOnce();
	expect(mocks.check).toHaveBeenCalledWith(expected);
	expect(result).toEqual(audit);
	record(state, { root: '/repo', flags }, result);
}

test('run without flags audits a coding task with an empty goal and no units', async () => {
	await run('run-defaults-kind-to-coding-and-empty-goal', {}, coding);
	expect(mocks.readLoop).not.toHaveBeenCalled();
});
test('run forwards kind, goal and plan and splits --units on commas, trimming and dropping blanks', async () => {
	await run(
		'run-passes-flag-values-and-splits-units',
		{ kind: 'planning', goal: 'Plan search', plan: 'plan.md', units: ' a.b , c.d,, ' },
		{
			kind: 'planning',
			goal: 'Plan search',
			plan: 'plan.md',
			loop: undefined,
			units: ['a.b', 'c.d']
		}
	);
});
test('run with --loop takes kind, goal and plan from the stored loop and ignores the other flags', async () => {
	mocks.readLoop.mockResolvedValueOnce({
		goal: 'Deliver search',
		completion: { kind: 'planning', plan: 'docs/plan.md' }
	});
	await run(
		'run-with-loop-uses-declared-completion',
		{ loop: 'delivery', kind: 'coding', goal: 'ignored', plan: 'ignored.md', units: 'u1' },
		{
			kind: 'planning',
			goal: 'Deliver search',
			plan: 'docs/plan.md',
			loop: 'delivery',
			units: ['u1']
		}
	);
	expect(mocks.readLoop).toHaveBeenCalledOnce();
	expect(mocks.readLoop).toHaveBeenCalledWith(loopState.loopPaths('/repo', 'delivery').state);
});
test('a loop with no completion block defaults to a coding task', async () => {
	mocks.readLoop.mockResolvedValueOnce({ goal: 'Deliver search' });
	await run(
		'run-with-loop-without-completion-defaults-kind',
		{ loop: 'delivery' },
		{ kind: 'coding', goal: 'Deliver search', plan: undefined, loop: 'delivery', units: [] }
	);
});
test('a loop name that is not lowercase kebab-case is rejected before anything is read', async () => {
	await expect(new taskCommand.TaskCommand('/repo').run({ loop: 'Bad Name' })).rejects.toThrow(
		'Loop name must use lowercase kebab-case.'
	);
	expect(mocks.readLoop).not.toHaveBeenCalled();
	expect(mocks.check).not.toHaveBeenCalled();
	record(
		'run-rejects-a-bad-loop-name',
		{ root: '/repo', flags: { loop: 'Bad Name' } },
		{ rejected: true }
	);
});
test('renderTaskAudit prints the verdict, each check, the limitation and the audit id', () => {
	const rendered = taskCommand.renderTaskAudit(audit);
	const failed = taskCommand.renderTaskAudit({ ...audit, passed: false });
	expect(rendered).toBe(
		'Task completion audit: passed\n[passed] c1: ok\n[failed] c2: missing proof\nHeuristic only.\nAudit: audit-1'
	);
	expect(failed.split('\n')[0]).toBe('Task completion audit: failed');
	record('render-task-audit-lists-checks', { audit }, { rendered, failed });
});

async function checkCommand(
	options: [string[], typeof audit, string, string, number | undefined, object]
): Promise<void> {
	const [args, result, state, expectedLog, expectedExit, expectedInput] = options;
	const previous = process.exitCode;
	process.exitCode = undefined;
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	mocks.check.mockResolvedValueOnce(result);
	try {
		const program = new Command();
		taskCommand.registerTaskCommand(program);
		await program.parseAsync(['node', 'harness', 'task', 'check', ...args]);
		expect(log).toHaveBeenCalledOnce();
		expect(log).toHaveBeenCalledWith(expectedLog);
		expect(process.exitCode).toBe(expectedExit);
		expect(mocks.check).toHaveBeenCalledWith(expectedInput);
		record(state, { args }, { logged: log.mock.calls[0][0], exitCode: process.exitCode });
	} finally {
		log.mockRestore();
		process.exitCode = previous;
	}
}
test('task check prints the rendered audit and sets exit code 1 when the audit failed', async () => {
	await checkCommand([
		['--goal', 'Implement search'],
		{ ...audit, passed: false },
		'check-subcommand-prints-text-and-sets-exit-code',
		taskCommand.renderTaskAudit({ ...audit, passed: false }),
		1,
		{ ...coding, goal: 'Implement search' }
	]);
});
test('task check --json prints the audit as JSON and leaves the exit code unset when it passed', async () => {
	await checkCommand([
		['--json', '--kind', 'planning', '--goal', 'Plan', '--plan', 'plan.md', '--units', 'u1,u2'],
		audit,
		'check-subcommand-json-leaves-exit-code-on-pass',
		JSON.stringify(audit, null, 2),
		undefined,
		{ kind: 'planning', goal: 'Plan', plan: 'plan.md', loop: undefined, units: ['u1', 'u2'] }
	]);
	expect(mocks.moduleRegister).toHaveBeenCalledOnce();
	expect(mocks.moduleRegister.mock.calls[0][0].name()).toBe('task');
	expect(mocks.orchestrationRegister).toHaveBeenCalledOnce();
	expect(mocks.orchestrationRegister.mock.calls[0][0].name()).toBe('task');
	record(
		'check-subcommand-json-leaves-exit-code-on-pass',
		{ command: 'task' },
		{
			returnValue: null,
			moduleTaskCalls: mocks.moduleRegister.mock.calls.length,
			orchestrationCalls: mocks.orchestrationRegister.mock.calls.length
		},
		'registerTaskCommand'
	);
});

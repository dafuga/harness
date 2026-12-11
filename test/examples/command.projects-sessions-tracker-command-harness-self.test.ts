import { test } from 'vitest';
import { harnessSelfCommand } from '../../src/commands/projects-sessions/tracker-command/harnessSelfCommand';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const UNIT = 'command.projects-sessions-tracker-command-harness-self';

test('A compiled binary entry under /$bunfs/ restarts with the runtime alone', () => {
	const input = {
		argv: ['/usr/local/bin/harness', '/$bunfs/root/harness'],
		runtime: '/usr/local/bin/harness'
	};
	const output = harnessSelfCommand(input.argv, input.runtime);

	expect(output).toEqual(['/usr/local/bin/harness']);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'harnessSelfCommand',
			state: 'compiled-binary-returns-runtime-only',
			evidence: 'examples-cases',
			file: 'compiled-binary-returns-runtime-only.json'
		},
		[{ name: 'compiled binary entry', input, output }]
	);
});

test('A source script entry restarts with the runtime plus the entry', () => {
	const input = {
		argv: ['/usr/bin/bun', '/repo/src/cli.ts', 'tracker', 'serve'],
		runtime: '/usr/bin/bun'
	};
	const output = harnessSelfCommand(input.argv, input.runtime);

	expect(output).toEqual(['/usr/bin/bun', '/repo/src/cli.ts']);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'harnessSelfCommand',
			state: 'source-entry-returns-runtime-and-entry',
			evidence: 'examples-cases',
			file: 'source-entry-returns-runtime-and-entry.json'
		},
		[{ name: 'source script entry drops later arguments', input, output }]
	);
});

test('No entry in argv restarts with the runtime alone', () => {
	const inputs = [
		{ argv: ['/usr/bin/bun'], runtime: '/usr/bin/bun' },
		{ argv: [], runtime: '/usr/bin/bun' },
		{ argv: ['/usr/bin/bun', ''], runtime: '/usr/bin/bun' }
	];
	const cases = inputs.map((input, index) => ({
		name: ['argv with only runtime', 'empty argv', 'empty entry'][index],
		input,
		output: harnessSelfCommand(input.argv, input.runtime)
	}));

	expect(cases.map(({ output }) => output)).toEqual([
		['/usr/bin/bun'],
		['/usr/bin/bun'],
		['/usr/bin/bun']
	]);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'harnessSelfCommand',
			state: 'missing-entry-returns-runtime-only',
			evidence: 'examples-cases',
			file: 'missing-entry-returns-runtime-only.json'
		},
		cases
	);
});

test('Only a leading /$bunfs/ marks a compiled entry', () => {
	const input = {
		argv: ['/usr/bin/bun', '/work/$bunfs/app.ts'],
		runtime: '/usr/bin/bun'
	};
	const output = harnessSelfCommand(input.argv, input.runtime);

	expect(output).toEqual(['/usr/bin/bun', '/work/$bunfs/app.ts']);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'harnessSelfCommand',
			state: 'bunfs-prefix-must-be-at-start',
			evidence: 'examples-cases',
			file: 'bunfs-prefix-must-be-at-start.json'
		},
		[{ name: 'bunfs appears after a path prefix', input, output }]
	);
});

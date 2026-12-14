import type { NodeCase } from '../../../scripts/contract-tester/caseSchema.types';

const GREET = `export async function greet(directory: { name(id: number): Promise<string> }, id: number) {
	if (id < 0) throw new RangeError('unknown id');
	return { text: 'hello ' + (await directory.name(id)) };
}`;
const REGISTER = `export function register(command: any) {
	command.command('wave').action(() => console.log('wave'));
}`;

export const correct = `${GREET}\n${REGISTER}\n`;

const broken = (greet: [string, string] | undefined, register?: [string, string]) =>
	`${greet ? GREET.replace(...greet) : GREET}\n${register ? REGISTER.replace(...register) : REGISTER}\n`;

export const mutants = [
	{
		name: 'value',
		lane: 'call',
		fault: 'returns another value',
		source: broken(["'hello '", "'bye '"])
	},
	{
		name: 'extra-key',
		lane: 'call',
		fault: 'returns an extra field',
		source: broken(['return { text', 'return { id, text'])
	},
	{
		name: 'throws',
		lane: 'call',
		fault: 'throws instead of returning',
		source: broken(['id < 0', 'id >= 0'])
	},
	{
		name: 'skips',
		lane: 'call',
		fault: 'never asks its dependency',
		source: broken(['(await directory.name(id))', "'Ada'"])
	},
	{
		name: 'arguments',
		lane: 'call',
		fault: 'asks its dependency with other arguments',
		source: broken(['directory.name(id)', 'directory.name(id + 1)'])
	},
	{
		name: 'twice',
		lane: 'call',
		fault: 'asks its dependency twice',
		source: broken(['return {', 'await directory.name(id);\n\treturn {'])
	},
	{
		name: 'stdout',
		lane: 'cli',
		fault: 'prints other output',
		source: broken(undefined, ["log('wave')", "log('waves')"])
	},
	{
		name: 'stderr',
		lane: 'cli',
		fault: 'also writes to standard error',
		source: broken(undefined, [
			"console.log('wave')",
			"{ console.log('wave'); console.error('x'); }"
		])
	},
	{
		name: 'missing',
		lane: 'cli',
		fault: 'does not register the command',
		source: broken(undefined, ["command('wave')", "command('nod')"])
	}
] as const;

export const callRow = (source: string): NodeCase => ({
	id: 'greets',
	kind: 'call',
	target: { source, export: 'greet' },
	args: [{ fake: 'fixture.directory' }, { value: 7 }],
	fakes: [
		{
			provider: 'fixture.directory',
			operation: 'Directory.name',
			args: [7],
			expect: { value: 'Ada' }
		}
	],
	providers: [
		{ id: 'fixture.directory', members: { name: { operation: 'Directory.name', async: true } } }
	],
	expect: { value: { text: 'hello Ada' } }
});

export const cliRow = (source: string): NodeCase => ({
	id: 'prints',
	kind: 'cli',
	target: { source, export: 'register' },
	argv: ['wave'],
	fakes: [],
	providers: [],
	expect: { exit: 0, stdout: 'wave\n', stderr: '' }
});

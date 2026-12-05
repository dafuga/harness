import { Command } from 'commander';
import { describe, expect, test } from 'vitest';
import { BuildCommand } from '../../../src/commands/development-tooling/BuildCommand';
import { buildGuide } from '../../../src/guides/development-tooling/build';

function subcommand(name: string) {
	const program = new Command();
	new BuildCommand().register(program);
	const build = program.commands.find((cmd) => cmd.name() === 'build')!;
	return build.commands.find((cmd) => cmd.name() === name)!;
}

describe('build CLI flags for --parts and continue --concurrency', () => {
	test('build page registers --parts <names>', () => {
		const page = subcommand('page');
		expect(page.options.some((opt) => opt.long === '--parts')).toBe(true);
		expect(page.helpInformation()).toContain('--parts <names>');
	});

	test('build continue registers --concurrency <count>', () => {
		const cont = subcommand('continue');
		expect(cont.options.some((opt) => opt.long === '--concurrency')).toBe(true);
		expect(cont.helpInformation()).toContain('--concurrency <count>');
	});

	test('build guide documents --parts and continue --concurrency', () => {
		const text = [...buildGuide.steps, ...buildGuide.exampleCommands].join('\n');
		expect(text).toContain('--parts');
		expect(text).toContain('--concurrency');
	});
});

// @harness-uid u_td7mnxvj43
import { Command, CommanderError } from 'commander';
import { formatWithOptions, isDeepStrictEqual } from 'node:util';
import type { CliCase } from './caseSchema.types';

export async function executeCliCase(
	register: (command: Command) => unknown,
	test: CliCase
): Promise<void> {
	let stdout = '',
		stderr = '',
		exit = 0;
	const command = new Command('harness')
		.configureOutput({
			writeOut: (text) => {
				stdout += text;
			},
			writeErr: (text) => {
				stderr += text;
			},
			getOutHelpWidth: () => 80,
			getErrHelpWidth: () => 80
		})
		.exitOverride();
	const { log, warn, error } = console;
	const line = (values: unknown[]) => `${formatWithOptions({ colors: false }, ...values)}\n`;
	console.log = (...values: unknown[]) => {
		stdout += line(values);
	};
	console.warn = console.error = (...values: unknown[]) => {
		stderr += line(values);
	};
	try {
		await register(command);
		await command.parseAsync(test.argv, { from: 'user' });
	} catch (error) {
		if (!(error instanceof CommanderError)) throw error;
		exit = error.exitCode;
	} finally {
		console.log = log;
		console.warn = warn;
		console.error = error;
	}
	if (!isDeepStrictEqual({ stdout, stderr, exit }, test.expect))
		throw new Error(`CLI output or exit differs from the exact expectation (exit ${exit}).`);
}

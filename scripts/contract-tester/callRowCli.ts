import { Command, CommanderError } from 'commander';
import { formatWithOptions } from 'node:util';
import type { CliRun } from './callRowWorker.types';

/** Thrown in place of ending the process when the command calls `process.exit`. */
class ExitCall extends Error {
	constructor(readonly code: number) {
		super(`process.exit(${code})`);
		this.name = 'ExitCall';
	}
}

function asText(chunk: unknown): string {
	return typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8');
}

/**
 * Replaces what a command writes to and ends the process with, and returns the function that
 * puts everything back. Console lines are formatted as `executeCliCase` formats them.
 */
function capture(run: CliRun): () => void {
	const { log, warn, error } = console;
	const { exit, exitCode } = process;
	const out = process.stdout.write;
	const err = process.stderr.write;
	const line = (values: unknown[]) => `${formatWithOptions({ colors: false }, ...values)}\n`;
	console.log = (...values: unknown[]) => void (run.stdout += line(values));
	console.warn = console.error = (...values: unknown[]) => void (run.stderr += line(values));
	process.stdout.write = ((chunk: unknown) => Boolean((run.stdout += asText(chunk)))) as typeof out;
	process.stderr.write = ((chunk: unknown) => Boolean((run.stderr += asText(chunk)))) as typeof err;
	process.exitCode = undefined;
	process.exit = ((code?: number) => {
		throw new ExitCall(code ?? (Number(process.exitCode) || 0));
	}) as typeof exit;
	return () => {
		Object.assign(console, { log, warn, error });
		Object.assign(process, { exit, exitCode });
		process.stdout.write = out;
		process.stderr.write = err;
	};
}

/**
 * Registers the target on a fresh Commander program, as `executeCliCase` does, and parses the
 * row's argv. The exit code is Commander's, or the one given to `process.exit`, or the
 * `process.exitCode` the command left behind. Any other thrown value is the row's thrown error.
 */
export async function runCommandLine(
	register: (args: unknown[]) => unknown,
	argv: string[]
): Promise<CliRun> {
	const run: CliRun = { exit: 0, stdout: '', stderr: '' };
	const program = new Command('harness')
		.configureOutput({
			writeOut: (text) => void (run.stdout += text),
			writeErr: (text) => void (run.stderr += text),
			getOutHelpWidth: () => 80,
			getErrHelpWidth: () => 80
		})
		.exitOverride();
	const restore = capture(run);
	try {
		await register([program]);
		await program.parseAsync(argv, { from: 'user' });
		run.exit = Number(process.exitCode) || 0;
	} catch (thrown) {
		if (thrown instanceof CommanderError) run.exit = thrown.exitCode;
		else if (thrown instanceof ExitCall) run.exit = thrown.code;
		else throw thrown;
	} finally {
		restore();
	}
	return run;
}

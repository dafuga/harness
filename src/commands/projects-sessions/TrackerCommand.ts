// @harness-uid u_r7qgepnoax
import type { Command } from 'commander';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { constants, homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { TrackerCosSupervisorCommand } from './TrackerCosSupervisorCommand';
import { TrackerCutoverCommand } from './TrackerCutoverCommand';
import { TrackerHealthCommand } from './TrackerHealthCommand';
import { TrackerRehearsalCommand } from './TrackerRehearsalCommand';
import { TrackerServeCommand } from './TrackerServeCommand';
import { TrackerServiceCommand } from './TrackerServiceCommand';
import { TrackerSuperviseCommand } from './TrackerSuperviseCommand';
import { runNativeTracker, selectedTrackerConfig } from './tracker-command/runNativeTracker';

export class TrackerCommand {
	register(program: Command): void {
		program
			.command('tracker [args...]')
			.description('Use the shared Tracker service.')
			.allowUnknownOption()
			.action(async (args: string[]) => {
				process.exitCode = await this.run(args);
			});
	}

	run(args: string[]): number | Promise<number> {
		if (args[0] === 'verify-cutover') return new TrackerCutoverCommand().run(args.slice(1));
		if (args[0] === 'cos-supervise') return new TrackerCosSupervisorCommand().run(args.slice(1));
		if (args[0] === 'modules')
			return import('./ModulesStatusCommand').then(({ ModulesStatusCommand }) =>
				new ModulesStatusCommand().run(args.slice(1))
			);
		if (args[0] === 'serve') return new TrackerServeCommand().run(args.slice(1));
		if (args[0] === 'rehearse') return new TrackerRehearsalCommand().run(args.slice(1));
		if (args[0] === 'health') return new TrackerHealthCommand().run(args.slice(1));
		if (args[0] === 'supervise') return new TrackerSuperviseCommand().run(args.slice(1));
		if (args[0] === 'service') return new TrackerServiceCommand().run(args.slice(1));
		const native = selectedTrackerConfig();
		if (native !== undefined) return runNativeTracker(args, native);
		return runLegacyTracker(args);
	}
}

function runLegacyTracker(args: string[]): number {
	if (process.env.HARNESS_TRACKER_FORWARD_PARENT === String(process.ppid)) {
		console.error('tracker: the shim needs a retained legacy client.');
		return 126;
	}
	const executable = legacyExecutable();
	if (!isAbsolute(executable)) {
		console.error('tracker: HARNESS_TRACKER_LEGACY_BIN must be an absolute path.');
		return 126;
	}
	const result = spawnSync(executable, args, {
		stdio: 'inherit',
		env: { ...process.env, HARNESS_TRACKER_FORWARD_PARENT: String(process.pid) }
	});
	if (result.error) {
		console.error('tracker: could not start the legacy client. Check HARNESS_TRACKER_LEGACY_BIN.');
		return 'code' in result.error && result.error.code === 'ENOENT' ? 127 : 126;
	}
	if (result.status !== null) return result.status;
	return result.signal ? 128 + constants.signals[result.signal] : 1;
}

function legacyExecutable(): string {
	const configured = process.env.HARNESS_TRACKER_LEGACY_BIN;
	if (configured) return configured;
	const local = join(homedir(), '.local');
	const retained = join(local, 'libexec', 'harness', 'tracker-legacy');
	return existsSync(retained) ? retained : join(local, 'bin', 'tracker');
}

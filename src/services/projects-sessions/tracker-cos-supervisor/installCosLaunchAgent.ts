// @harness-uid u_lqjswpwrpz
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cosHostCommand } from '../../../adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';
import type { CosSupervisorOptions } from '../TrackerCosSupervisorService.types';
import { cosLaunchAgentLabel, cosLaunchAgentPlist } from './cosLaunchAgentPlist';

/** Load the per-user LaunchAgent that runs one check a minute, or remove it. */
export async function installCosLaunchAgent(
	options: CosSupervisorOptions,
	{ program, args }: { program: string[]; args: string[] },
	remove: boolean
): Promise<string> {
	if (process.platform !== 'darwin')
		throw new DOMException('The LaunchAgent is only for macOS', 'NotSupportedError');
	const domain = `gui/${process.getuid?.()}`;
	const agent = join(options.home, 'Library', 'LaunchAgents', `${cosLaunchAgentLabel}.plist`);
	const launchctl = (...words: string[]) =>
		cosHostCommand(options, ['/bin/launchctl', ...words], AbortSignal.timeout(30_000));
	await launchctl('bootout', `${domain}/${cosLaunchAgentLabel}`);
	if (remove) {
		rmSync(agent, { force: true });
		return `Removed ${cosLaunchAgentLabel}`;
	}
	if (!statSync(options.directory, { throwIfNoEntry: false })?.isDirectory())
		throw new TypeError(`${options.directory} is not a directory`);
	const log = join(options.stateDirectory, `${options.session}.log`);
	for (const directory of [dirname(agent), options.stateDirectory])
		mkdirSync(directory, { recursive: true, mode: 0o700 });
	const plist = cosLaunchAgentPlist({
		program: [...releasedExecutable(options.home, program), ...args],
		log
	});
	writeFileSync(agent, plist, { mode: 0o600 });
	const loaded = await launchctl('bootstrap', domain, agent);
	if (loaded.code !== 0)
		throw new DOMException(`launchctl bootstrap failed: ${loaded.stderr.trim()}`, 'OperationError');
	return `Installed ${cosLaunchAgentLabel}, checking tmux ${options.session} every 60 s; log ${log}`;
}

/** Each release repoints this link, so the agent follows upgrades without a reinstall. */
function releasedExecutable(home: string, program: string[]): string[] {
	const link = join(home, '.local', 'libexec', 'harness', 'harness');
	return existsSync(link) ? [link, ...program.slice(-2)] : program;
}

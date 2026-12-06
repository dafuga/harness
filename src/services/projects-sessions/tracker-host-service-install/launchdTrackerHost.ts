// @harness-uid u_i2zk7o2rko
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type {
	TrackerHostInstallInput,
	TrackerHostInstallPorts
} from '../TrackerHostInstallService.types';
import { requireHostCommand, writeHostFiles } from './hostFileWrites';
import { trackerHealthAgentPlist, trackerRecoveryAgentPlist } from './trackerHealthAgentPlist';
import type { TrackerHost } from './trackerHost.types';

const serviceLabel = 'local.harness.tracker';
const healthLabel = 'local.harness.tracker-health';
const recoveryLabel = 'local.harness.tracker-recover';
const agents = [
	[healthLabel, trackerHealthAgentPlist],
	[recoveryLabel, trackerRecoveryAgentPlist]
] as const;

/**
 * macOS already restarts a service that exits. This adds the one-minute check that restarts a hung
 * one, and the health check, which also rotates its logs.
 */
export const launchdTrackerHost: TrackerHost = {
	files(input, ports) {
		const service = serviceAgent(input, ports);
		return agents.map(([label, plist]) => ({
			path: agentPath(input, label),
			content: plist(label, input, service)
		}));
	},
	install(input, ports) {
		const files = this.files(input, ports);
		writeHostFiles(files);
		for (const [index, [label]] of agents.entries()) {
			const { path } = files[index];
			requireHostCommand(ports, '/usr/bin/plutil', ['-lint', path]);
			ports.run('/bin/launchctl', ['bootout', `gui/${input.uid}/${label}`]);
			requireHostCommand(ports, '/bin/launchctl', ['bootstrap', `gui/${input.uid}`, path]);
		}
		return [
			`installed ${healthLabel}; it first runs at the next 4-hour slot`,
			`installed ${recoveryLabel}; it checks the service every 60 s`,
			`The ${serviceLabel} service agent is unchanged.`
		];
	},
	uninstall(input, ports) {
		for (const [label] of agents) {
			ports.run('/bin/launchctl', ['bootout', `gui/${input.uid}/${label}`]);
			rmSync(agentPath(input, label), { force: true });
		}
		return [
			`removed ${healthLabel} and ${recoveryLabel}; the ${serviceLabel} service agent is unchanged`
		];
	}
};

function agentPath({ home }: TrackerHostInstallInput, label: string): string {
	return join(home, 'Library', 'LaunchAgents', `${label}.plist`);
}

/** The service agent's path and log files, when it exists. */
function serviceAgent(input: TrackerHostInstallInput, ports: TrackerHostInstallPorts) {
	const path = agentPath(input, serviceLabel);
	const read = (key: string) => {
		const result = ports.run('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', path]);
		return result.status === 0 ? result.stdout.replace(/\n$/, '') : undefined;
	};
	if (read('ProgramArguments.0') === undefined) return undefined;
	const logs = [read('StandardOutPath'), read('StandardErrorPath')];
	return { path, logs: [...new Set(logs.filter((log) => log !== undefined))] };
}

// @harness-uid u_trvsc33zhs
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { TrackerHostInstallInput } from '../TrackerHostInstallService.types';
import { trackerHealthTimes } from '../tracker-host-supervisor-service/trackerHealthTimes';
import { danielQuietHours } from '../tracker-notification-service/notificationRules';
import { requireHostCommand, writeHostFiles } from './hostFileWrites';
import { systemdWord } from './systemdWord';
import type { TrackerHost } from './trackerHost.types';

const service = 'harness-tracker.service';
const timer = 'harness-tracker-health.timer';
const recoveryTimer = 'harness-tracker-recover.timer';
const names = [
	service,
	'harness-tracker-health.service',
	timer,
	'harness-tracker-recover.service',
	recoveryTimer
];

export const systemdTrackerHost: TrackerHost = {
	files(input) {
		const directory = unitDirectory(input);
		return units(input).map((content, index) => ({
			path: join(directory, names[index]),
			content
		}));
	},
	install(input, ports) {
		writeHostFiles(this.files(input, ports));
		requireHostCommand(ports, 'systemctl', ['--user', 'daemon-reload']);
		requireHostCommand(ports, 'systemctl', ['--user', 'enable', service, timer, recoveryTimer]);
		requireHostCommand(ports, 'systemctl', ['--user', 'restart', service, timer, recoveryTimer]);
		return [
			`installed and started ${service}, ${timer} and ${recoveryTimer}`,
			'Logs go to the journal, which rotates them: journalctl --user -u harness-tracker',
			'To start at boot without a login, run once: loginctl enable-linger'
		];
	},
	uninstall(input, ports) {
		ports.run('systemctl', ['--user', 'disable', '--now', service, timer, recoveryTimer]);
		for (const { path } of this.files(input, ports)) rmSync(path, { force: true });
		ports.run('systemctl', ['--user', 'daemon-reload']);
		return ['removed the Tracker systemd units; data and configuration are unchanged'];
	}
};

function unitDirectory({ home }: TrackerHostInstallInput): string {
	return join(home, '.config', 'systemd', 'user');
}

function units({ executable, config, role, home }: TrackerHostInstallInput): string[] {
	const command = (...words: string[]) => [executable, ...words].map(systemdWord).join(' ');
	const tmpBase = join(home, '.cache', 'harness-tmp');
	const tmpEnvironment = [
		`Environment=${systemdWord(`TMPDIR=${tmpBase}`)}`,
		`Environment=${systemdWord(`TMP=${tmpBase}`)}`,
		`Environment=${systemdWord(`TEMP=${tmpBase}`)}`,
		`Environment=${systemdWord(`NODE_COMPILE_CACHE=${join(tmpBase, 'node-compile-cache')}`)}`,
		`Environment=${systemdWord(`PWTEST_CACHE_DIR=${join(tmpBase, 'playwright-transform-cache')}`)}`
	].join('\n');
	const slots = trackerHealthTimes.map(
		(time) => `OnCalendar=*-*-* ${time}:00 ${danielQuietHours.tz}`
	);
	return [
		`[Unit]
Description=Harness Tracker service
After=network-online.target
StartLimitIntervalSec=0

[Service]
${tmpEnvironment}
ExecStart=${command('tracker', 'serve', '--config', config, '--role', role)}
Restart=always
RestartSec=5
# A restart must not end the agent tmux sessions this service started.
KillMode=process

[Install]
WantedBy=default.target
`,
		`[Unit]
Description=Harness Tracker health check

[Service]
Type=oneshot
ExecStart=${command('tracker', 'health', '--alert', '--config', config)}
SuccessExitStatus=1
TimeoutStartSec=120
`,
		`[Unit]
Description=Harness Tracker health schedule

[Timer]
OnActiveSec=5min
${slots.join('\n')}
Persistent=true

[Install]
WantedBy=timers.target
`,
		...recoveryUnits(command('tracker', 'health', '--recover', '--config', config))
	];
}

/** The one-minute self-recovery check, which also restarts a service that is running but hung. */
function recoveryUnits(check: string): string[] {
	return [
		`[Unit]
Description=Harness Tracker self-recovery check

[Service]
Type=oneshot
ExecStart=${check}
SuccessExitStatus=1
TimeoutStartSec=180
`,
		`[Unit]
Description=Harness Tracker self-recovery every minute

[Timer]
OnActiveSec=60
OnUnitActiveSec=60
AccuracySec=5

[Install]
WantedBy=timers.target
`
	];
}

// @harness-uid u_ve7tiaqoam
// @harness-uid u_relayhealth3
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
	TrackerRelayConfig,
	TrackerRelayPort,
	TrackerRelayRun
} from './trackerRelayHealth.types';

const exec = promisify(execFile);
const sshOptions = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8'];

const run: TrackerRelayRun = (file, args, signal) =>
	exec(file, [...args], { signal, timeout: 30_000, encoding: 'utf8' });

/** Probes from the spoke side and repairs from here; commands are injectable for tests. */
export function trackerRelayPort(
	uid: number = process.getuid?.() ?? 0,
	runCommand: TrackerRelayRun = run
): TrackerRelayPort {
	const remote = (relay: TrackerRelayConfig, command: string, signal: AbortSignal) =>
		runCommand('/usr/bin/ssh', ['-F', relay.sshConfig, ...sshOptions, relay.host, command], signal);
	return {
		async probe(relay, signal) {
			// Any HTTP status proves the hub answered; 000 means no connection or a hung tunnel.
			const { stdout } = await remote(
				relay,
				`curl -s -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:${relay.port}/`,
				signal
			);
			return /^[1-5]\d\d$/.test(stdout.trim());
		},
		async restart(relay, signal) {
			// A dead sshd can keep the port bound so the relay cannot re-listen (MB2, 7 Dec).
			await remote(relay, clearStaleListener(relay.port), signal).catch(() => undefined);
			await runCommand('/bin/launchctl', ['kickstart', '-k', `gui/${uid}/${relay.label}`], signal);
		}
	};
}

/** Kills only sshd listeners on the relay port; anything else holding it is left alone. */
export function clearStaleListener(port: number): string {
	return (
		`for p in $(lsof -tiTCP:${port} -sTCP:LISTEN 2>/dev/null); do ` +
		`case "$(ps -o comm= -p $p)" in *sshd*) kill $p;; esac; done; true`
	);
}

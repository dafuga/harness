// @harness-uid u_brlpykl7az
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, statfsSync } from 'node:fs';
import { cpus, homedir, loadavg } from 'node:os';
import { join } from 'node:path';
import type {
	TrackerHealthHeadlessImage,
	TrackerHealthHost,
	TrackerHealthProcess
} from '../TrackerHealthService.types';
import { trackerProcessRows } from './trackerProcessRows';

export function localTrackerHealthHost(): TrackerHealthHost {
	return {
		freeDiskBytes(path) {
			const stat = statfsSync(path);
			return stat.bavail * stat.bsize;
		},
		availableMemoryMb: linuxAvailableMemoryMb,
		load15: () => loadavg()[2],
		cores: cpus().length || 1,
		processes: listProcesses,
		headlessImage: macosHeadlessImage
	};
}

/** macOS reports little free memory by design, so only Linux is judged. */
function linuxAvailableMemoryMb(): number | null {
	if (process.platform !== 'linux') return null;
	const match = /MemAvailable:\s+(\d+)/.exec(readFileSync('/proc/meminfo', 'utf8'));
	return match ? Number(match[1]) / 1024 : null;
}

function macosHeadlessImage(): TrackerHealthHeadlessImage | null {
	if (process.platform !== 'darwin') return null;
	const profileDir = join(homedir(), '.colima', 'harness-browser');
	const configured = process.env.HEADLESS_RUN_DOCKER_SOCKET;
	if (!configured && !existsSync(profileDir)) return null;
	const socket = configured ?? join(profileDir, 'docker.sock');
	const image = process.env.HEADLESS_RUN_IMAGE ?? 'tracker-headless:local';
	if (!statSync(socket, { throwIfNoEntry: false })?.isSocket()) {
		return {
			ok: false,
			detail: `headless VM socket missing at ${socket}; run deploy/headless-run/setup.sh`
		};
	}
	return inspectHeadlessImage(socket, image);
}

function inspectHeadlessImage(socket: string, image: string): TrackerHealthHeadlessImage {
	try {
		const env = { ...process.env };
		delete env.DOCKER_CONTEXT;
		delete env.DOCKER_HOST;
		execFileSync('docker', ['--host', `unix://${socket}`, 'image', 'inspect', image], {
			env,
			stdio: 'ignore',
			timeout: 10_000
		});
		return { ok: true, detail: `${image} ready in ${socket}` };
	} catch {
		return {
			ok: false,
			detail: `${image} missing in VM (${socket}); run deploy/headless-run/setup.sh`
		};
	}
}

function listProcesses(): TrackerHealthProcess[] {
	const output = execFileSync('ps', ['-axww', '-o', 'pid=,etime=,command='], {
		encoding: 'utf8',
		maxBuffer: 16 * 1024 * 1024,
		timeout: 10_000
	});
	return trackerProcessRows(output);
}

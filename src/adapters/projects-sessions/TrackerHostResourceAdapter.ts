// @harness-uid u_q3q7iyuldw
import { existsSync, readFileSync, statfsSync, statSync } from 'node:fs';
import { availableParallelism, freemem, loadavg, totalmem } from 'node:os';
import { dirname } from 'node:path';
import type {
	TrackerHostResources,
	TrackerHostVolume
} from '../../utils/projects-sessions/trackerHostResources.types';
import {
	readMacAvailableDiskBytes,
	readTrackerMetricsCommand
} from './tracker-machine-sampler-adapter/readTrackerMemory';
import { parseTrackerPressureFree } from './tracker-machine-sampler-adapter/trackerMemoryParsers';

/** Admission runs several times per scheduler tick; reuse one memory reading briefly. */
const memoryAge = 5000;
/** Each dispatch tick refreshes the Mac reading first, and a tick may run for two minutes. */
const maximumMemoryAge = 120_000;
const macDataVolume = '/System/Volumes/Data';

/** Read the local computer's load, memory, disk and inode availability. */
export class TrackerHostResourceAdapter implements TrackerHostResources {
	private reading?: {
		at: number;
		value: ReturnType<TrackerHostResources['memory']>;
		disk?: { dev: number; bytes: number };
	};
	private refreshing?: Promise<void>;

	constructor(
		private readonly platform: typeof process.platform = process.platform,
		private readonly readMacDisk: (
			path: string
		) => Promise<number | undefined> = readMacAvailableDiskBytes
	) {}

	cores(): number {
		return availableParallelism();
	}

	load(): readonly [number, number] {
		const [one, five] = loadavg();
		return [one, five];
	}

	memory() {
		if (this.platform === 'darwin') {
			void this.refresh();
			return this.age() < maximumMemoryAge ? this.reading!.value : unknownMemory();
		}
		if (this.age() >= memoryAge) this.reading = { at: Date.now(), value: otherMemory() };
		return this.reading!.value;
	}

	/**
	 * Never wait for a Mac reading inside a synchronous process call: Bun 1.2.18 serves requests
	 * during one, which crashes the service.
	 */
	refresh(): Promise<void> {
		if (this.platform !== 'darwin' || this.age() < memoryAge) return Promise.resolve();
		this.refreshing ??= Promise.all([macMemory(), macDataDisk(this.readMacDisk)])
			.then(([value, disk]) => {
				this.reading = { at: Date.now(), value, disk };
			})
			.finally(() => {
				this.refreshing = undefined;
			});
		return this.refreshing;
	}

	private age(): number {
		return this.reading ? Date.now() - this.reading.at : Infinity;
	}

	volume(path: string): TrackerHostVolume {
		let target = path;
		while (!existsSync(target) && dirname(target) !== target) target = dirname(target);
		const { bavail, bsize, files, ffree } = statfsSync(target);
		const freeBytes = this.availableDiskBytes(target, bavail * bsize);
		return {
			freeGB: freeBytes / 1024 ** 3,
			...(files > 0 && { freeInodes: ffree, inodeFreePercent: (100 * ffree) / files })
		};
	}

	private availableDiskBytes(target: string, posixFreeBytes: number): number {
		if (this.platform !== 'darwin') return posixFreeBytes;
		void this.refresh();
		const disk = this.age() < maximumMemoryAge ? this.reading?.disk : undefined;
		if (!disk) return posixFreeBytes;
		return statSync(target).dev === disk.dev
			? Math.max(posixFreeBytes, disk.bytes)
			: posixFreeBytes;
	}
}

/** macOS APFS snapshots pin deleted blocks until needed; include purgeable important-usage space. */
async function macDataDisk(
	readMacDisk: (path: string) => Promise<number | undefined>
): Promise<{ dev: number; bytes: number } | undefined> {
	const target = existsSync(macDataVolume) ? macDataVolume : '/';
	const bytes = await readMacDisk(target);
	if (bytes === undefined) return undefined;
	try {
		return { dev: statSync(target).dev, bytes };
	} catch {
		return undefined;
	}
}

/** macOS free pages alone understate availability; use the system's pressure reading. */
async function macMemory() {
	const output = await readTrackerMetricsCommand('/usr/bin/memory_pressure', ['-Q']);
	const freePercent = parseTrackerPressureFree(output);
	if (freePercent === undefined) return unknownMemory();
	return { freePercent, availableMB: (totalmem() * freePercent) / 100 / 1024 ** 2 };
}

/** An unknown percentage holds Mac launches until a reading is available. */
function unknownMemory() {
	return { freePercent: null, availableMB: freemem() / 1024 ** 2 };
}

function otherMemory() {
	let available = freemem();
	try {
		const match = /MemAvailable:\s+(\d+) kB/.exec(readFileSync('/proc/meminfo', 'utf8'));
		if (match) available = Number(match[1]) * 1024;
	} catch {
		// Hosts without /proc report free memory.
	}
	return { freePercent: (100 * available) / totalmem(), availableMB: available / 1024 ** 2 };
}

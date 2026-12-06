// @harness-uid u_gkkvalncwm
import type {
	TrackerMachineRole,
	TrackerMachineRow,
	TrackerMachineState,
	TrackerResourceSample
} from './trackerMachine.types';

const minute = 60_000;
/** A computer is offline after five minutes without a sample. */
export const trackerSampleOfflineMs = 5 * minute;
const swapWindow = 10 * minute;

export const trackerBusyLoadPerCore = 1;
export const trackerOverloadedLoadPerCore = 1.5;
export const trackerMacHeavyTestLoad = 15;
export const trackerMacSessionMemoryReservePercent = 25;
export const trackerUtilizationTargets = { cpu: 80, ram: 75 };

export function trackerActualUtilization(sample: TrackerResourceSample) {
	const ramFree = sample.ram.pressure_free_pct ?? sample.ram.available_pct;
	return {
		cpu: sample.cpu_busy_pct === null ? null : percent(sample.cpu_busy_pct),
		ram: percent(100 - ramFree)
	};
}

function percent(value: number): number {
	return Math.round(Math.max(0, Math.min(100, value)));
}

const sustainedLoadPrefix = '5-min load ';
const cpuOverloadPrefix = 'CPU ';
const severeLoadPrefix = 'System load ';
const sampleGap = 150_000;

export function trackerDiskAlertFloor(platform: string): number {
	return platform === 'darwin' ? 60 : 20;
}

const overloaded = {
	loadPerCore: trackerOverloadedLoadPerCore,
	ramPct: 10,
	swapGrowthMB: 512,
	cpuBusyPct: 90
};
const busy = { loadPerCore: trackerBusyLoadPerCore, ramPct: 15, swapGrowthMB: 256, cpuBusyPct: 75 };
const roles = new Map<string, TrackerMachineRole>([
	['grok-box', 'shared'],
	['harbor-mbp-2', 'runner'],
	['daniel-primary-mbp', 'primary']
]);

export function trackerMachineRole(node: string): TrackerMachineRole {
	return roles.get(node) ?? 'other';
}

export function trackerMacRole(role: TrackerMachineRole): boolean {
	return role === 'primary' || role === 'runner';
}

/** A GiB above the existing Mac memory reserve buys one pending launch. */
export function trackerMacSessionRamSlots(availableMB: number, freePercent: number | null): number {
	const reserve = trackerMacSessionMemoryReservePercent;
	if (freePercent === null || freePercent <= reserve) return 0;
	return Math.floor((availableMB * (freePercent - reserve)) / freePercent / 1024);
}

export function trackerMacReportedRamSlots(ram: TrackerResourceSample['ram']): number {
	const percent = ram.pressure_free_pct ?? ram.available_pct;
	return trackerMacSessionRamSlots((ram.total_mb * percent) / 100, percent);
}

/** Keep memory, swap and disk overload holds for Mac sessions, independent of CPU load. */
export function trackerSessionOverload(row: TrackerMachineRow): string | undefined {
	if (row.status !== 'overloaded') return undefined;
	const mac = trackerMacRole(row.role);
	return row.reasons.find((reason) => !mac || !isCpuReason(reason));
}

function isCpuReason(reason: string): boolean {
	return [sustainedLoadPrefix, cpuOverloadPrefix, severeLoadPrefix].some((p) =>
		reason.startsWith(p)
	);
}

/** True when an overload is a confirmed severe spike, memory pressure, or low disk. */
export function trackerUrgentOverload(
	row: TrackerMachineRow,
	recent: readonly TrackerResourceSample[]
): boolean {
	if (row.status !== 'overloaded' || !row.sample) return false;
	if (row.reasons.some((reason) => !isCpuReason(reason))) return true;
	const latest = row.sample;
	if (!isSevereLoad(latest)) return false;
	const at = Date.parse(latest.at);
	const prior = recent
		.filter((sample) => Date.parse(sample.at) < at)
		.sort((left, right) => right.at.localeCompare(left.at))[0];
	return prior && at - Date.parse(prior.at) <= sampleGap ? isSevereLoad(prior) : false;
}

function isSevereLoad(sample: TrackerResourceSample): boolean {
	const one = sample.load[0] ?? 0;
	if (one <= 3 * sample.cores) return false;
	return (
		sample.platform !== 'darwin' ||
		sample.cpu_busy_pct === null ||
		sample.cpu_busy_pct >= 85 ||
		one > 5 * sample.cores
	);
}

/** Judge current machine health. Recent swap growth only counts during elevated memory pressure. */
export function trackerMachineStatus(
	latest: TrackerResourceSample | null,
	recent: readonly TrackerResourceSample[],
	now: number
): Pick<TrackerMachineRow, 'status' | 'reasons' | 'age_s'> {
	if (!latest) return { status: 'offline', reasons: ['never reported a sample'], age_s: null };
	const age = now - Date.parse(latest.at);
	const age_s = Math.round(age / 1000);
	if (!(age <= trackerSampleOfflineMs))
		return { status: 'offline', reasons: [`no sample for ${Math.round(age / minute)} min`], age_s };
	const pressure = latest.ram.pressure;
	const growth =
		pressure === 'warn' || pressure === 'critical' ? swapGrowthMB([...recent, latest], now) : 0;
	for (const [status, limits] of levels) {
		const reasons = breaches(latest, growth, { limits, status });
		if (reasons.length) return { status, reasons, age_s };
	}
	return { status: 'ok', reasons: [], age_s };
}

const levels = [
	['overloaded', overloaded],
	['busy', busy]
] as const;

/** Swap growth in MB from the oldest to the newest sample of the last ten minutes. */
function swapGrowthMB(samples: readonly TrackerResourceSample[], now: number): number {
	const window = samples
		.filter(({ at }) => now - Date.parse(at) <= swapWindow)
		.sort((left, right) => left.at.localeCompare(right.at));
	const first = window.at(0);
	const last = window.at(-1);
	return first && last ? last.swap.used_mb - first.swap.used_mb : 0;
}

function breaches(
	sample: TrackerResourceSample,
	growth: number,
	{ limits, status }: { limits: typeof overloaded; status: TrackerMachineState }
): string[] {
	const reasons: string[] = [];
	const cpu = cpuBreach(sample, limits, status);
	if (cpu) reasons.push(cpu);
	const swap = swapBreach(sample, growth, limits.swapGrowthMB, status);
	reasons.push(...memoryBreaches(sample.ram, limits.ramPct, status, Boolean(swap)));
	if (swap) reasons.push(swap);
	const floor = diskFloorFor(sample.platform, status);
	for (const disk of sample.disks)
		if (disk.free_gb < floor)
			reasons.push(`disk ${disk.mount} ${disk.free_gb} GB free (${disk.free_pct}%)`);
	return reasons;
}

function swapBreach(
	sample: TrackerResourceSample,
	growth: number,
	limitMB: number,
	status: TrackerMachineState
): string | undefined {
	if (growth > limitMB) return `swap grew ${growth} MB in 10 min`;
	const elevated = sample.ram.pressure === 'warn' || sample.ram.pressure === 'critical';
	const full = sample.swap.total_mb > 0 && sample.swap.used_mb / sample.swap.total_mb >= 0.9;
	if (status === 'overloaded' && elevated && full)
		return `swap ${round(sample.swap.used_mb / 1024)}/${round(sample.swap.total_mb / 1024)} GB used`;
	return undefined;
}

function diskFloorFor(platform: string, status: TrackerMachineState): number {
	if (status === 'overloaded') return trackerDiskAlertFloor(platform);
	return platform === 'darwin' ? 60 : 30;
}

function cpuBreach(
	sample: TrackerResourceSample,
	limits: typeof overloaded,
	status: TrackerMachineState
): string | undefined {
	if (status === 'overloaded' && isSevereLoad(sample))
		return `${severeLoadPrefix}${round((sample.load[0] ?? 0) / sample.cores)}x capacity (1-min load ${sample.load[0]})`;
	const busyText = cpuBusyText(sample.cpu_busy_pct, limits.cpuBusyPct);
	// macOS load average counts waiting threads, so use CPU busy % when available instead of load alone.
	if (sample.platform === 'darwin' && sample.cpu_busy_pct !== null) return busyText;
	const load = sample.load[1] ?? 0;
	const loadLimit = limits.loadPerCore * sample.cores;
	if (load > loadLimit)
		return `${sustainedLoadPrefix}${load} > ${round(loadLimit)} (${limits.loadPerCore}x ${sample.cores} cores)`;
	return busyText;
}

function cpuBusyText(busyPct: number | null, limit: number): string | undefined {
	if (busyPct === null || busyPct < limit) return undefined;
	return `${cpuOverloadPrefix}${round(busyPct)}% busy (${round(100 - busyPct)}% idle)`;
}

function memoryBreaches(
	ram: TrackerResourceSample['ram'],
	floor: number,
	status: TrackerMachineState,
	swapStressed: boolean
): string[] {
	const reasons: string[] = [];
	const percent = ram.pressure_free_pct ?? ram.available_pct;
	if (percent < floor)
		reasons.push(
			`RAM available ${percent}% < ${floor}% (${round(ram.available_mb / 1024)} GB free)`
		);
	const pressure = status === 'overloaded' ? 'critical' : 'warn';
	if (ram.pressure === pressure || (swapStressed && ram.pressure === 'warn'))
		reasons.push(`macOS memory pressure ${ram.pressure}`);
	return reasons;
}

function round(value: number): number {
	return Math.round(value * 10) / 10;
}

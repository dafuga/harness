import type { TrackerResourceSample } from '../../src/utils/projects-sessions/trackerMachine.types';

/** An idle computer; each test overrides the readings it cares about. */
export function resourceSample(
	at: number,
	over: Partial<TrackerResourceSample> = {}
): TrackerResourceSample {
	return {
		at: new Date(at).toISOString(),
		platform: 'darwin',
		cores: 10,
		load: [1, 1, 1],
		cpu_busy_pct: 5,
		ram: { total_mb: 65_536, used_mb: 16_384, available_mb: 49_152, available_pct: 75 },
		swap: { total_mb: 2048, used_mb: 100 },
		disks: [{ mount: '/System/Volumes/Data', total_gb: 900, free_gb: 300, free_pct: 33 }],
		agents: { claude: 0, codex: 0, test_runners: 0, browsers: 0 },
		top_cpu: [],
		top_rss: [],
		...over
	};
}

export function runnerReport(at: number, projects: string[], freeSlots = 2) {
	const stamp = new Date(at).toISOString();
	return {
		enabled: true,
		last_tick_at: stamp,
		last_error: null,
		capacity: {
			freeSlots,
			projects: Object.fromEntries(projects.map((name) => [name, { freeGB: 200, freePct: 40 }]))
		}
	};
}

// A fleet reading with enough swap growth to overload while macOS reports warning pressure.
export const fleetSwapPressure = {
	ram: {
		total_mb: 36_864,
		used_mb: 31_883,
		available_mb: 4_981,
		available_pct: 13.5,
		pressure: 'warn',
		pressure_free_pct: 27
	},
	swap: { total_mb: 22_528, used_mb: 21_617 }
} satisfies Partial<TrackerResourceSample>;

export const fleetSwapRecovery = {
	...fleetSwapPressure,
	ram: { ...fleetSwapPressure.ram, pressure: 'normal', pressure_free_pct: 62 }
} satisfies Partial<TrackerResourceSample>;

// @harness-uid u_47p4ljwkx5
import type {
	TrackerProcessGroup,
	TrackerResourceSample,
	TrackerWorkDemand,
	TrackerWorkKind
} from './trackerMachine.types';

const noWork = { cores: 0, ramGB: 0 };

export const trackerWorkRamGB: Record<TrackerWorkKind, number> = {
	codex: 1.5,
	claude: 2,
	'browser-tests': 4,
	build: 4,
	general: 2
};

export const estimatedCores: Record<TrackerWorkKind, number> = {
	codex: 0.25,
	claude: 0.25,
	'browser-tests': 4,
	build: 5,
	general: 0.25
};

/** Use the upper quartile of distinct observed process-group peaks, with cold-start defaults. */
export function trackerObservedDemand(
	kind: TrackerWorkKind,
	history: readonly TrackerResourceSample[]
): TrackerWorkDemand {
	const fallback = { cores: estimatedCores[kind], ramGB: trackerWorkRamGB[kind] };
	const peaks = new Map<string, TrackerWorkDemand>();
	for (const sample of history) {
		for (const group of [...sample.top_cpu, ...sample.top_rss]) {
			if (!matchesObservedKind(group, kind)) continue;
			const old = peaks.get(group.label) ?? noWork;
			peaks.set(group.label, {
				cores: Math.max(old.cores, group.cpu / 100),
				ramGB: Math.max(old.ramGB, group.rss_mb / 1024)
			});
		}
	}
	if (peaks.size < 3) return fallback;
	const observations = [...peaks.values()];
	const quartile = (key: keyof TrackerWorkDemand) =>
		observations.map((sample) => sample[key]).sort((a, b) => a - b)[
			Math.floor(observations.length * 0.75)
		];
	return { cores: Math.max(0.1, quartile('cores')), ramGB: Math.max(0.5, quartile('ramGB')) };
}

function matchesObservedKind(group: TrackerProcessGroup, kind: TrackerWorkKind): boolean {
	const heavy = group.kind === 'test-runner' || group.kind === 'browser';
	if (kind === 'browser-tests' || kind === 'build') return heavy;
	return !heavy && group.cpu <= 75 && group.rss_mb <= 2560;
}

import { shortCommit } from '../../../helpers/strings/shortCommit';
import type { ProjectCommitBuildContext } from '../../../components/projects-sessions/hub-home/partCommitBuild.types';
import type { Placement, Platform } from './PlatformsFactory';

export const kinds = [
	'Pages',
	'Components',
	'App factories',
	'Server factories',
	'Build tools',
	'Adapters'
] as const;
export type Kind = (typeof kinds)[number];
export const enabled = (p: Platform) => p.status.toLowerCase() !== 'not set up';

export const iconFor = (id: string) => {
	if (id === 'macos') return 'M5 5h14v10H5zM2.5 18.5h19';
	if (id === 'cli') return 'M3 4.5h18v15H3zM7 9.5l3 2.5-3 2.5M12.5 15H17';
	if (id === 'web')
		return 'M3.5 12a8.5 8.5 0 1 1 17 0a8.5 8.5 0 1 1-17 0h17M12 3.5c2.6 2.6 3.6 5.4 3.6 8.5s-1 5.9-3.6 8.5C9.4 17.9 8.4 15.1 8.4 12s1-5.9 3.6-8.5z';
	if (['ios', 'android'].includes(id))
		return 'M9 3h6q2 0 2 2v14q0 2-2 2H9q-2 0-2-2V5q0-2 2-2M11 18h2';
	return 'M7 18.5a4.2 4.2 0 0 1-.5-8.4 5.8 5.8 0 0 1 11.2 1.2 3.7 3.7 0 0 1-.5 7.2z';
};
export function counts(rows: Placement[], id: string) {
	return kinds
		.map((kind) => ({ kind, n: rows.filter((r) => r.kind === kind && r.on.includes(id)).length }))
		.filter((c) => c.n);
}

const releaseDate = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'short',
	timeZone: 'UTC'
});

/** Shorten only a Hub-generated release stamp whose commit matches this build. */
export function platformRelease(p: Platform) {
	const commit = p.build && /^[0-9a-f]{40}$/i.test(p.build) ? p.build : null;
	const stamp = p.version?.match(/^([0-9]+[.][0-9]+[.][0-9]+)-([0-9a-f]{40})[.][0-9]+$/i);
	const version = stamp && stamp[2] === commit ? stamp[1] : p.version;
	const build = commit ? 'Commit ' + shortCommit(commit) : p.build;
	const date = p.recordedAt && new Date(p.recordedAt);
	const when = date && Number.isFinite(date.getTime()) ? releaseDate.format(date) : p.recordedAt;
	return { version, details: [build, when].filter(Boolean).join(' · ') };
}

const comparisonGroups = [
	['ios'], ['android'], ['web'], ['macos', 'windows'], ['worker', 'server']
];

export const comparisonKinds: Kind[] = [
	'Server factories', 'Adapters', 'Pages', 'Components', 'App factories'
];

const testLabels = {
	tested: 'Passing', failing: 'Failing', 'not-tested': 'Not tested on this version', testing: 'Testing'
};

/** Count a shared placement once across the active members of a comparison column. */
export function platformComparison(
	platforms: Platform[],
	rows: Placement[],
	status?: ProjectCommitBuildContext['platforms']
) {
	return comparisonGroups.flatMap((ids) => {
		const members = ids.flatMap((id) => platforms.filter((p) => p.id === id));
		const active = members.filter(enabled);
		const first = active[0] ?? members[0];
		if (!first) return [];
		const desktop = ids.includes('macos');
		const server = ids.includes('worker');
		const heading = desktop
			? ids.map((id) => `${id === 'macos' ? 'macOS' : 'Windows'} ${active.some((p) => p.id === id) ? 'set up' : 'not set up'}`).join(' · ')
			: undefined;
		const meta = active.length === 1 ? status?.[first.id] : undefined;
		const percent = meta?.build?.builtPercent;
		const test = meta?.test?.status;
		return [{
			platform: first,
			title: desktop ? 'Desktop' : server ? 'Server' : first.name,
			heading,
			active,
			percent: percent != null && percent >= 0 && percent <= 100 ? percent : undefined,
			tests: test ? testLabels[test] : 'Not shown here',
			placements: rows.filter((r) => active.some((p) => r.on.includes(p.id)))
		}];
	});
}

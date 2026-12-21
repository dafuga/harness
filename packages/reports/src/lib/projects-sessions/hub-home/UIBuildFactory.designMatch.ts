import type { BuildDesignMatchData } from '../../../components/projects-sessions/hub-home/designMatch.types';
import type { PartBuiltWireEntry } from './BuildStatusFactory.types';

/** @pure The parts recorded for one build; a part with no difference count is left out. */
function buildParts(buildId: string, entries: readonly PartBuiltWireEntry[]) {
	return entries.flatMap(({ id, designMatch }) =>
		designMatch?.buildId === buildId && designMatch.differences !== undefined
			? [
					{
						id,
						label: id,
						matchPercent: designMatch.finalMatchPercent,
						differences: designMatch.differences
					}
				]
			: []
	);
}

/** @pure A part's design match with what the record holds about its build; absent stays absent. */
export function toDesignMatchData(
	entry: PartBuiltWireEntry,
	entries: readonly PartBuiltWireEntry[]
): BuildDesignMatchData | null {
	if (!entry.designMatch) return null;
	const { buildId, planTitle, differences: _count, part: _part, ...match } = entry.designMatch;
	const parts = buildId ? buildParts(buildId, entries) : [];
	// Without its own build record an entry carries the current checkout, not the build's branch.
	const recorded = entry.build?.recordedAt ? entry.build : null;
	return {
		...match,
		...(parts.length ? { parts } : {}),
		...(planTitle ? { planTitle } : {}),
		...(recorded?.branch ? { branch: recorded.branch } : {}),
		...(recorded?.pr ? { prNumber: recorded.pr } : {})
	};
}

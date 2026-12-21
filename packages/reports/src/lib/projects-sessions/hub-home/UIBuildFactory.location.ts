import type {
	BuildLocation,
	BuildMissingPart,
	PartBuiltWireEntry
} from './BuildStatusFactory.types';

/** @pure Where the built code of a part lives. */
export function mapLocation(entry: PartBuiltWireEntry): BuildLocation {
	if (entry.status === 'not-built') return { kind: 'none' };
	const b = entry.build;
	if (!b) return { kind: 'unrecorded' };
	if (b.branch && (entry.status === 'building' || !b.version)) {
		return { kind: 'branch', branch: b.branch, prNumber: b.pr, sha: b.commit };
	}
	return b.version
		? { kind: 'build', version: b.version, sha: b.commit, builtAt: b.recordedAt }
		: { kind: 'unrecorded' };
}

/** @pure The child parts a part still needs. */
export function mapMissingParts(entry: PartBuiltWireEntry): BuildMissingPart[] {
	return entry.stillToBuild.map((child) => ({
		id: child.id,
		label: child.id,
		kindLabel: child.kind,
		status: child.status === 'building' ? 'building' : 'not-built'
	}));
}

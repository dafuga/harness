import type { ProjectSummary } from 'collaboration';
import type {
	HomeProjectPart,
	HomeProjectPartsEntry,
	HomeProjectPartsRead
} from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type {
	ProjectSnapshot,
	Verification
} from '../../../../desktop/src/models/development-tooling/Desktop.types';
import type { CatalogEntity } from '../../../../desktop/src/models/development-tooling/DesktopEntity.types';

const verifications = new Set<Verification>(['verified', 'failed', 'unverified', 'unknown']);

function toVerification(status: string): Verification {
	if (verifications.has(status as Verification)) return status as Verification;
	return status === 'Live' || status === 'Complete' ? 'verified' : 'unknown';
}

function partKind(category: HomeProjectPart['category']): string {
	if (category === 'Factories') return 'factory';
	return category === 'Pages' ? 'page' : 'component';
}

function toCatalogEntity(part: HomeProjectPart): CatalogEntity {
	return {
		id: part.id,
		category: part.category === 'Pages' ? 'pages' : 'components',
		kind: partKind(part.category),
		title: part.title,
		summary: part.summary,
		changed: false,
		planned: part.status === 'Planned',
		hasPlan: false,
		lifecycle: null,
		verification: toVerification(part.status),
		verificationNote: '',
		latestVersion: part.version ?? null,
		approvedVersion: null,
		threadCount: 0,
		thumbnail: null
	};
}

/** Converts one live project-parts entry from a linked computer into a read-only ProjectSnapshot. */
export function liveProjectSnapshot(entry: HomeProjectPartsEntry): ProjectSnapshot {
	return {
		project: { id: entry.id, name: entry.name, root: '', kind: 'local' },
		revision: { branch: entry.branch, commit: entry.commit, tip: entry.commit, atTip: true },
		branches: [],
		commits: [],
		entities: entry.parts.map(toCatalogEntity),
		writable: false
	};
}

function liveProjectSummary(
	entry: HomeProjectPartsEntry,
	actorId: string,
	readAt: string
): ProjectSummary {
	return {
		id: entry.id,
		name: entry.name,
		role: 'owner',
		ownerId: actorId,
		createdAt: readAt,
		sourceRepository: { id: 0, owner: '', name: entry.name, private: true, installationId: 0 }
	};
}

/**
 * Merges live project parts from a linked computer with the Hub's shared project list.
 * Live local projects not present in the shared list are appended with their live snapshots ready.
 */
export function mergeLiveProjectParts(
	shared: ProjectSummary[] | null,
	live: HomeProjectPartsRead | null,
	actorId: string
): {
	list: ProjectSummary[] | null;
	snapshots: Record<string, ProjectSnapshot>;
	liveOnlyIds: string[];
} {
	const snapshots: Record<string, ProjectSnapshot> = {};
	if (!live?.projects.length) return { list: shared, snapshots, liveOnlyIds: [] };
	const base = shared ?? [];
	const knownIds = new Set(base.map((p) => p.id));
	const added: ProjectSummary[] = [];
	const liveOnlyIds: string[] = [];
	for (const entry of live.projects) {
		snapshots[entry.id] = liveProjectSnapshot(entry);
		if (!knownIds.has(entry.id)) {
			added.push(liveProjectSummary(entry, actorId, live.readAt));
			liveOnlyIds.push(entry.id);
		}
	}
	return { list: [...base, ...added], snapshots, liveOnlyIds };
}

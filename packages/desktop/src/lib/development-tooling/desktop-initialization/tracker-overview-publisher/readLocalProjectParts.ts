import type {
	HomeProjectPart,
	HomeProjectPartsSource
} from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import { catalogParts } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
import type { ProjectSnapshot } from '../../../../models/development-tooling/Desktop.types';
import type { RemoteHostOptions } from '../../../../services/networking-security/remote-host-service/RemoteHostService.types';
import { ProjectSessionService } from '../../../../services/projects-sessions/project-session-service/ProjectSessionService';

type LocalStores = Pick<RemoteHostOptions['shared'], 'registry' | 'outbox' | 'arbiter' | 'cache'>;

function toHomePart(part: ReturnType<typeof catalogParts>[number]): HomeProjectPart {
	return {
		id: part.id,
		title: part.title,
		category: part.category,
		status: part.status,
		summary: part.summary,
		...(part.version ? { version: part.version } : {})
	};
}

function projectEntry(id: string, name: string, snapshot: ProjectSnapshot): HomeProjectPartsSource {
	const latest = snapshot.commits[0];
	return {
		id,
		name,
		branch: snapshot.revision.branch,
		commit: snapshot.revision.commit,
		changedAt: latest?.committedAt ?? latest?.authoredAt,
		parts: catalogParts(snapshot).map(toHomePart)
	};
}

/**
 * Reads live project parts from every opened local project in the desktop registry, using the
 * shared projection cache and stripping all local filesystem paths.
 */
export function createLocalProjectPartsReader(
	stores: LocalStores
): () => Promise<HomeProjectPartsSource[] | null> {
	return async () => {
		try {
			const listed = await stores.registry.list();
			const results: HomeProjectPartsSource[] = [];
			for (const record of listed) {
				if (!record.root) continue;
				const session = new ProjectSessionService({
					registry: stores.registry,
					outbox: stores.outbox,
					arbiter: stores.arbiter,
					cache: stores.cache
				});
				try {
					const snapshot = await session.open(record.root);
					results.push(projectEntry(record.id, record.name, snapshot));
				} catch {
					// Skip an unreadable project so the rest of the live catalog still answers.
				}
			}
			return results;
		} catch {
			return null;
		}
	};
}

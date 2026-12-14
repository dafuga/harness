// @harness-uid u_gkqforuxtp
import { Buffer } from 'node:buffer';
import { snapshotRepositoryDocument } from '../../../../../../../src/services/projects-sessions/tracker-ask-attachments/snapshotRepositoryDocument';
import { trackerAttachmentLimits as attachmentLimits } from '../../../../../../../src/utils/projects-sessions/trackerAttachmentLimits';
import { hubRaw } from '../../../../utils/development-tooling/hubRaw';
import type { Dependencies, MessageQuery } from './HubProjectionService.types';
import type { DesignCanvasQuery } from './hubDesignCanvases.types';
import { HubEvidenceService } from './hub-evidence-service/HubEvidenceService';
import type {
	EntityEvidenceQuery,
	EvidenceArtifactQuery
} from '../../../../../../desktop/src/models/verification-evidence/DesktopEvidence.types';
import { hubHistory } from '../../../../utils/git-source-history/hubHistory';
import type { Actor } from 'collaboration';
import type { ThreadMessage } from '../../../../../../desktop/src/models/development-tooling/Desktop.types';
import type { RevisionQuery } from '../../../../../../desktop/src/models/development-tooling/DesktopBridge.types';
import { hubSource, hubRead } from '../../../../utils/development-tooling/hubSource';
import type { HubSourceContext } from '../../../../utils/development-tooling/hubSource';
import {
	hubCatalog,
	hubOwnedPaths,
	hubAttestPlan
} from '../../../../utils/networking-security/hub-catalog/hubCatalog';
import { hubRecords } from '../../../../utils/development-tooling/hubRecords';
import { hubFail } from '../../../../utils/development-tooling/hubJson';
import { hubMessages } from './hubThreads';
import { hubThreads } from '../../../../utils/networking-security/hubThreads';
import { hubPlans } from '../../../../utils/networking-security/hubPlans';
import { hubDesignImage } from './hubDesigns';
import { hubSnapshot } from './hubSnapshot';
import { hubAttachedCanvas, hubDesignCanvases } from './hubDesignCanvases';
import { hubEntity } from './hubEntity';
import { hubExplorerPart, hubExplorerParts } from './hub-explorer-parts/hubExplorerLoad';
import type { ExplorerPartKind } from './hub-explorer-parts/hubExplorerParts.types';
import { HubProofService } from './hub-proof-service/HubProofService';
import type {
	ExplorerProofCatalog,
	ProofArtifactQuery,
	ProofQuery
} from './hub-proof-service/hubProof.types';
import { hubProjectionCache } from '../../../../utils/development-tooling/hubProjectionCache';
import { RemoteProjectResponseValidator } from '../../../../../../desktop/src/validators/RemoteProjectResponseValidator';
import type {
	EntityEvidenceResult,
	EvidenceArtifactResult
} from '../../../../../../desktop/src/models/verification-evidence/DesktopEvidence.types';
import type { ProjectSnapshot } from '../../../../../../desktop/src/models/development-tooling/Desktop.types';
import type { HistoryEvent } from '../../../../../../desktop/src/models/development-tooling/DesktopEntity.types';
export class HubProjectionService {
	private readonly recorded: HubEvidenceService;
	private readonly proofs: HubProofService;
	constructor(private context: Dependencies) {
		this.recorded = new HubEvidenceService(context);
		this.proofs = new HubProofService(context, this.recorded);
	}
	evidence(
		actor: Actor,
		projectId: string,
		query: EntityEvidenceQuery
	): Promise<EntityEvidenceResult> {
		return this.recorded.evidence(actor, projectId, query);
	}
	artifact(
		actor: Actor,
		projectId: string,
		query: EvidenceArtifactQuery
	): Promise<EvidenceArtifactResult> {
		return this.recorded.artifact(actor, projectId, query);
	}
	private async load(actor: Actor, projectId: string, ref: string) {
		const project = await this.context.api.getProject(actor, projectId);
		return hubSource({ ...this.context, actor, project, ref });
	}
	async snapshot(actor: Actor, projectId: string, query: RevisionQuery): Promise<ProjectSnapshot> {
		const project = await this.context.api.getProject(actor, projectId);
		return hubSnapshot({ ...this.context, actor, project }, query);
	}
	async designs(actor: Actor, projectId: string, query: DesignCanvasQuery) {
		const project = await this.context.api.getProject(actor, projectId);
		return hubDesignCanvases({ ...this.context, actor, project }, query);
	}
	async attachedCanvas(actor: Actor, repo: string, commit: string, name: string) {
		const project = await attachedProject(this.context, actor, repo);
		return hubAttachedCanvas({ ...this.context, actor, project }, name, commit);
	}
	async attachedDocument(actor: Actor, repo: string, ref: string, path: string) {
		const project = await attachedProject(this.context, actor, repo);
		const context = await hubSource({ ...this.context, actor, project, ref });
		return pinnedDocument(context, repo, ref, path);
	}
	async registry(actor: Actor, projectId: string, commit: string) {
		return readRegistry(await this.load(actor, projectId, commit));
	}
	/** Project parts at one pinned commit; load() enforces per-project membership. */
	async explorerParts(actor: Actor, projectId: string, commit: string) {
		const project = await this.context.api.getProject(actor, projectId);
		const context = await hubSource({ ...this.context, actor, project, ref: commit });
		return hubExplorerParts(context, projectId, project.name);
	}
	async explorerPart(
		actor: Actor,
		projectId: string,
		commit: string,
		kind: ExplorerPartKind,
		partId: string
	) {
		const project = await this.context.api.getProject(actor, projectId);
		const context = await hubSource({ ...this.context, actor, project, ref: commit });
		return hubExplorerPart(context, projectId, kind, partId, project.name);
	}
	proofCatalog(actor: Actor, projectId: string, query: ProofQuery): Promise<ExplorerProofCatalog> {
		return this.proofs.catalog(actor, projectId, query);
	}
	proofArtifact(
		actor: Actor,
		projectId: string,
		query: ProofArtifactQuery
	): Promise<EvidenceArtifactResult> {
		return this.proofs.artifact(actor, projectId, query);
	}
	async entity(
		actor: Actor,
		projectId: string,
		query: { entityId: string; commit: string; branch: string }
	) {
		const context = await this.load(actor, projectId, query.commit);
		const shared = await this.context.api.listThreads(actor, {
			projectId,
			entityId: query.entityId,
			commit: query.commit
		});
		const entity = await hubProjectionCache(
			context,
			{
				profile: 'entity:' + query.entityId,
				accept: (value) => new RemoteProjectResponseValidator().entity(value, query.entityId)
			},
			() => hubEntity(context, { ...query, shared: [] })
		);
		return { ...entity, threadCount: shared.length, threads: hubThreads(shared) };
	}
	async history(
		actor: Actor,
		projectId: string,
		query: { entityId: string; commit: string; page: number; branch: string }
	): Promise<{ entries: HistoryEvent[]; complete: boolean; nextPage: number | null }> {
		const context = await this.load(actor, projectId, query.commit),
			data = await hubCatalog(context);
		const unit = data.units.find((u) => u.id === query.entityId),
			plan = data.plans.find((p) => p.unitId === query.entityId);
		if (!unit && !plan) return hubFail('not-found');
		return hubProjectionCache(
			context,
			{
				profile: `history:${query.entityId}:${query.page}`,
				accept: (value) => new RemoteProjectResponseValidator().history(value)
			},
			() =>
				hubHistory(context, {
					page: query.page,
					branch: query.branch,
					paths: [...(unit ? unit.owns.source : []), ...(plan ? [plan.path] : [])]
				})
		);
	}
	async source(
		actor: Actor,
		projectId: string,
		query: { entityId: string; commit: string; path: string }
	) {
		const context = await this.load(actor, projectId, query.commit),
			data = await hubCatalog(context),
			unit = data.units.find((u) => u.id === query.entityId);
		if (!unit || !hubOwnedPaths(context, unit).includes(query.path)) return hubFail('forbidden');
		return {
			path: query.path,
			text: new TextDecoder().decode(await hubRead(context, query.path))
		};
	}
	async image(
		actor: Actor,
		projectId: string,
		query: {
			entityId: string;
			commit: string;
			version: string;
			sha256: string;
		}
	) {
		const context = await this.load(actor, projectId, query.commit);
		return readDesignImage(context, query);
	}
	messages(actor: Actor, projectId: string, query: MessageQuery): Promise<ThreadMessage[]> {
		return readMessages(this.context.api, { actor, projectId, query });
	}
}
/** An ask identifies a repository by name, but project membership identifies its installation. */
async function attachedProject(context: Dependencies, actor: Actor, repo: string) {
	const matches = ({ owner, name }: { owner: string; name: string }) =>
		`${owner}/${name}`.toLowerCase() === repo.toLowerCase();
	const projects = await context.api.listProjects(actor);
	const listed = projects.find(({ sourceRepository }) => matches(sourceRepository));
	if (!listed) return hubFail('not-found');
	const project = await context.api.getProject(actor, listed.id);
	if (!matches(project.sourceRepository)) return hubFail('not-found');
	return project;
}

async function pinnedDocument(context: HubSourceContext, repo: string, ref: string, path: string) {
	if (context.commit !== ref) return hubFail('ref-mismatch');
	return snapshotRepositoryDocument(
		{ repo, ref, path },
		{
			async file(_repo, name) {
				const entry = context.entries.find(
					(candidate) =>
						candidate.path === name &&
						candidate.type === 'blob' &&
						['100644', '100755'].includes(candidate.mode)
				);
				if (!entry) return hubFail('not-found');
				const limit = name === path ? attachmentLimits.markdownBytes : attachmentLimits.imageChars;
				if ((entry.size ?? Infinity) > limit) return hubFail('metadata-too-large');
				const bytes = await hubRaw(context, entry);
				if (bytes.length > limit) return hubFail('metadata-too-large');
				return Buffer.from(bytes);
			}
		}
	);
}
async function readDesignImage(
	context: HubSourceContext,
	query: Parameters<typeof hubDesignImage>[2] & { entityId: string }
) {
	const plan = (await hubPlans(context)).find((item) => item.unitId === query.entityId);
	if (!plan) return hubFail('not-found');
	hubAttestPlan(
		plan,
		(await hubRecords(context)).find((unit) => unit.id === plan.unitId)
	);
	return hubDesignImage(context, plan, query);
}

async function readMessages(
	api: Dependencies['api'],
	{ actor, projectId, query }: { actor: Actor; projectId: string; query: MessageQuery }
): Promise<ThreadMessage[]> {
	const { entityId, commit, threadId } = query;
	const threads = await api.listThreads(actor, { projectId, entityId, commit });
	const thread = threads.find((t) => t.id === threadId);
	if (!thread) return hubFail('not-found');
	return hubMessages(thread);
}
async function readRegistry(context: HubSourceContext) {
	return { commit: context.commit, units: await hubRecords(context) };
}

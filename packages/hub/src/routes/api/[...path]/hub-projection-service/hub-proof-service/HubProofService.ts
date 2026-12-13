// @harness-uid u_proofapi04
import type { Actor } from 'collaboration';
import type { EvidenceArtifactResult } from '../../../../../../../desktop/src/models/verification-evidence/DesktopEvidence.types';
import { hubFail } from '../../../../../utils/development-tooling/hubJson';
import { hubSource } from '../../../../../utils/development-tooling/hubSource';
import { hubCatalog } from '../../../../../utils/networking-security/hub-catalog/hubCatalog';
import type { Dependencies } from '../HubProjectionService.types';
import type { HubEvidenceService } from '../hub-evidence-service/HubEvidenceService';
import { buildProofCatalog, proofBinding, proofEntry, verifyProofArtifact } from './hubProof';
import type { ExplorerProofCatalog, ProofArtifactQuery, ProofQuery } from './hubProof.types';

/**
 * Authenticated private proof reads for one project's pages and components.
 * Tenant membership is enforced on every catalog and evidence read, revisions are pinned,
 * mock/fixture screenshots are excluded, and artifact bytes are verified as PNG + SHA-256.
 */
export class HubProofService {
	constructor(
		private readonly context: Dependencies,
		private readonly recorded: HubEvidenceService
	) {}

	async catalog(
		actor: Actor,
		projectId: string,
		query: ProofQuery
	): Promise<ExplorerProofCatalog> {
		const { kind, catalogTotals } = await this.target(actor, projectId, query);
		const result = await this.recorded.evidence(actor, projectId, {
			...query,
			entityId: query.targetId
		});
		return buildProofCatalog({ projectId, query, kind, catalogTotals, result });
	}

	async artifact(
		actor: Actor,
		projectId: string,
		query: ProofArtifactQuery
	): Promise<EvidenceArtifactResult> {
		const { kind } = await this.target(actor, projectId, query);
		try {
			const result = await this.recorded.evidence(actor, projectId, {
				...query,
				entityId: query.targetId
			});
			const entry = proofEntry(result, query, kind);
			const artifact = await this.recorded.artifact(
				actor,
				projectId,
				proofBinding(result, query, entry)
			);
			return await verifyProofArtifact(artifact, entry.sha256);
		} catch (error) {
			if (error instanceof Error && 'code' in error && ['artifact-corrupt', 'cache-hash-mismatch'].includes(String(error.code)))
				return hubFail('artifact-refused');
			throw error;
		}
	}

	private async target(
		actor: Actor,
		projectId: string,
		query: ProofQuery
	): Promise<{
		kind: ExplorerProofCatalog['target']['kind'];
		catalogTotals: { pages: number; components: number };
	}> {
		const project = await this.context.api.getProject(actor, projectId);
		const source = await hubSource({ ...this.context, actor, project, ref: query.commit });
		if (source.commit !== query.commit) return hubFail('revision-mismatch');
		const catalog = await hubCatalog(source);
		const target = catalog.items.find((item) => item.id === query.targetId);
		if (!target || !['pages', 'components'].includes(target.category))
			return hubFail('not-found');
		return {
			kind: target.category as ExplorerProofCatalog['target']['kind'],
			catalogTotals: {
				pages: catalog.items.filter((item) => item.category === 'pages').length,
				components: catalog.items.filter((item) => item.category === 'components').length
			}
		};
	}
}

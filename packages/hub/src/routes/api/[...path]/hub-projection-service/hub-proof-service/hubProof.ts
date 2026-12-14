// @harness-uid u_proofapi02
import type {
	EntityEvidenceResult,
	EvidenceArtifactQuery,
	EvidenceArtifactResult
} from '../../../../../../../desktop/src/models/verification-evidence/DesktopEvidence.types';
import { hubFail, hubHash } from '../../../../../utils/development-tooling/hubJson';
import { isPngBytes, newestProofs, sideProofs } from './hubProofCaptures';
import type {
	ExplorerProof,
	ExplorerProofCatalog,
	ProofArtifactQuery,
	ProofQuery
} from './hubProof.types';

export { isPngBytes };

/** Every proof capture the evidence of the target lists, on either side it was read with. */
export function proofEntries(
	result: EntityEvidenceResult,
	query: ProofQuery,
	kind: ExplorerProof['kind']
): ExplorerProof[] {
	if (result.identity.sourceCommit !== query.commit || result.evidence.after.commit !== query.commit)
		return hubFail('revision-mismatch');
	return newestProofs([
		...sideProofs(query, kind, 'after', result.evidence.after),
		...sideProofs(query, kind, 'before', result.evidence.before)
	]);
}

/** The catalog answer for one target: its proofs and totals counted from them and the catalog. */
export function buildProofCatalog(input: {
	projectId: string;
	query: ProofQuery;
	kind: ExplorerProof['kind'];
	catalogTotals: { pages: number; components: number };
	result: EntityEvidenceResult;
}): ExplorerProofCatalog {
	const proofs = proofEntries(input.result, input.query, input.kind);
	return {
		schema: 1,
		projectId: input.projectId,
		commit: input.query.commit,
		branch: input.query.branch,
		mode: input.query.mode,
		target: { id: input.query.targetId, kind: input.kind },
		proofs,
		totals: {
			pages: input.catalogTotals.pages,
			components: input.catalogTotals.components,
			proofs: proofs.length,
			states: new Set(proofs.map((proof) => proof.state)).size,
			viewports: new Set(proofs.map((proof) => proof.viewport)).size,
			current: proofs.filter((proof) => proof.current).length
		}
	};
}

function matchesArtifact(proof: ExplorerProof, query: ProofArtifactQuery): boolean {
	if (proof.state !== query.state || proof.buildId !== query.buildId) return false;
	if (proof.viewport !== query.viewport || proof.sha256 !== query.sha256) return false;
	return !query.side || proof.side === query.side;
}

/** The listed proof matching state, build, viewport, hash and optional side; else refused. */
export function proofEntry(
	result: EntityEvidenceResult,
	query: ProofArtifactQuery,
	kind: ExplorerProof['kind']
): ExplorerProof {
	const found = proofEntries(result, query, kind).find((proof) => matchesArtifact(proof, query));
	if (!found) return hubFail('artifact-refused');
	return found;
}

/** The artifact binding of a listed proof, rebuilt from the evidence read; no path is taken. */
export function proofBinding(
	result: EntityEvidenceResult,
	query: ProofArtifactQuery,
	entry: ExplorerProof
): EvidenceArtifactQuery {
	return {
		entityId: query.targetId,
		branch: query.branch,
		commit: query.commit,
		mode: query.mode,
		side: entry.side,
		recordId: entry.recordId,
		scenarioId: entry.scenarioId,
		state: entry.state,
		evidenceId: entry.evidenceId,
		viewport: entry.viewport,
		sha256: entry.sha256,
		notesRevision: result.identity.notesRevision,
		evidenceRevision: result.identity.evidenceRevision
	};
}

/** Verifies served proof bytes are genuine PNG with the exact expected SHA-256 digest. */
export async function verifyProofArtifact(
	artifact: EvidenceArtifactResult,
	expectedSha256: string
): Promise<EvidenceArtifactResult> {
	if (artifact.mediaType !== 'image/png' || !isPngBytes(artifact.bytes))
		return hubFail('artifact-refused');
	if (artifact.sha256 !== expectedSha256 || (await hubHash(artifact.bytes)) !== expectedSha256)
		return hubFail('artifact-corrupt');
	return artifact;
}

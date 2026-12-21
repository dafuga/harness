// @harness-uid u_jcfr2dqydh
import type { Actor } from 'collaboration';
import type {
	EntityEvidenceQuery,
	EntityEvidenceResult,
	EvidenceArtifactQuery as ArtifactQuery,
	EvidenceArtifactResult as ArtifactResult
} from '../../../../../../../desktop/src/models/verification-evidence/DesktopEvidence.types';
import { evidencePayload } from '../../../../../../../desktop/src/utils/verification-evidence/evidencePayload';
import { artifactAnswer } from '../../../../../../../desktop/src/utils/verification-evidence/artifact-answer/artifactAnswer';
import { artifactLimit } from '../../../../../../../desktop/src/utils/reports-media/artifactMedia';
import { recordedAnswer } from '../../../../../../../desktop/src/utils/verification-evidence/recorded-answer/recordedAnswer';
import { recordedCapture } from '../../../../../../../desktop/src/utils/reports-media/recordedCapture';
import { explorerEvidence } from '$reports/utils/explorer-ui/explorerEvidence';
import { hubFail } from '../../../../../utils/development-tooling/hubJson';
import { hubEvidenceOrigin } from '../../../../../utils/verification-evidence/hubEvidenceViews';
import type { HubSourceContext } from '../../../../../utils/development-tooling/hubSource';
import { hubEvidenceContext, hubEvidencePins, hubEvidenceScope } from './hubEvidenceScope';
import { type HubEvidenceDependencies } from '../../../../../utils/networking-security/hubEvidenceScope';

/** Authenticated request-scoped GitHub readers. Kept answers are disposable and principal scoped. */
export class HubEvidenceService {
	private readonly answers = new Map<string, EntityEvidenceResult>();
	constructor(private readonly deps: HubEvidenceDependencies) {}
	scope(base: HubSourceContext, query: EntityEvidenceQuery, tip: string) {
		return hubEvidenceScope(base, query, tip);
	}
	async evidence(
		actor: Actor,
		projectId: string,
		input: EntityEvidenceQuery
	): Promise<EntityEvidenceResult> {
		const query = {
			...evidencePayload('evidence:read', input as unknown as Record<string, unknown>),
			projectId
		} as EntityEvidenceQuery;
		const context = await hubEvidenceContext(this.deps, actor, query);
		const key = JSON.stringify([context.base.identity, query, context.tip]);
		let answer = this.answers.get(key);
		if (!answer) {
			const built = await hubEvidenceScope(context.base, query, context.tip);
			answer = recordedAnswer({ ...built, identity: context.base.identity });
			this.answers.set(key, answer);
			while (this.answers.size > 8) this.answers.delete(this.answers.keys().next().value!);
		}
		await this.authorize(actor, projectId, context.repository);
		return structuredClone(answer);
	}
	async artifact(actor: Actor, projectId: string, input: ArtifactQuery): Promise<ArtifactResult> {
		const query = {
			...evidencePayload('evidence:artifact', input as unknown as Record<string, unknown>),
			projectId
		} as ArtifactQuery;
		const context = await hubEvidenceContext(this.deps, actor, query);
		const { repository } = context;
		await hubEvidencePins(context.base, query);
		const built = await hubEvidenceScope(context.base, query, context.tip);
		let found;
		try {
			found = recordedCapture(
				explorerEvidence(built.scope, built.revisions, { id: query.entityId }),
				query
			);
		} catch {
			return hubFail('artifact-refused');
		}
		if (found.focused) return this.focusedArtifact(actor, projectId, { found, built, repository });
		const original = await hubEvidenceOrigin(built.history, found.record);
		if (!original || original.problems.length) return hubFail('artifact-refused');
		const fact = original.facts.get(found.capture.path);
		if (fact && fact.bytes > artifactLimit) return hubFail('artifact-too-large');
		let answer;
		try {
			const bytes = await built.history.attached.readFile(original.pointer, found.capture.path);
			answer = await artifactAnswer(found.capture, bytes);
		} catch {
			return hubFail('artifact-refused');
		}
		await this.authorize(actor, projectId, repository);
		return answer;
	}
	private async focusedArtifact(
		actor: Actor,
		projectId: string,
		context: {
			found: ReturnType<typeof recordedCapture>;
			built: Awaited<ReturnType<typeof hubEvidenceScope>>;
			repository: unknown;
		}
	) {
		const { found, built } = context;
		const notes = [...(await built.history.all()).values()].flatMap((item) => item.entries);
		const note = notes.find((item) => item.kind === 'regression' && item.record === found.record);
		if (note?.kind !== 'regression') return hubFail('artifact-refused');
		const loaded = await built.history.attached.regression(note);
		const answer = await artifactAnswer(found.capture, loaded.files.get(found.capture.path));
		await this.authorize(actor, projectId, context.repository);
		return answer;
	}
	private async authorize(actor: Actor, projectId: string, repository: unknown) {
		const current = await this.deps.api.getProject(actor, projectId);
		if (JSON.stringify(current.sourceRepository) !== JSON.stringify(repository))
			return hubFail('forbidden');
	}
}

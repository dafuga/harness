import { Buffer } from 'node:buffer';
import type { Actor } from 'collaboration';
import { snapshotRepositoryDocument } from '../../../../../../../src/services/projects-sessions/tracker-ask-attachments/snapshotRepositoryDocument';
import { trackerAttachmentLimits as attachmentLimits } from '../../../../../../../src/utils/projects-sessions/trackerAttachmentLimits';
import type { ThreadMessage } from '../../../../../../desktop/src/models/development-tooling/Desktop.types';
import { hubFail } from '../../../../utils/development-tooling/hubJson';
import { hubRaw } from '../../../../utils/development-tooling/hubRaw';
import { hubRecords } from '../../../../utils/development-tooling/hubRecords';
import type { HubSourceContext } from '../../../../utils/development-tooling/hubSource';
import { hubAttestPlan } from '../../../../utils/networking-security/hub-catalog/hubCatalog';
import { hubPlans } from '../../../../utils/networking-security/hubPlans';
import { hubDesignImage } from './hubDesigns';
import { hubMessages } from './hubThreads';
import type { Dependencies, MessageQuery } from './HubProjectionService.types';

/** An ask identifies a repository by name, but project membership identifies its installation. */
export async function attachedProject(context: Dependencies, actor: Actor, repo: string) {
	const matches = ({ owner, name }: { owner: string; name: string }) =>
		`${owner}/${name}`.toLowerCase() === repo.toLowerCase();
	const projects = await context.api.listProjects(actor);
	const listed = projects.find(({ sourceRepository }) => matches(sourceRepository));
	if (!listed) return hubFail('not-found');
	const project = await context.api.getProject(actor, listed.id);
	if (!matches(project.sourceRepository)) return hubFail('not-found');
	return project;
}

export async function pinnedDocument(context: HubSourceContext, repo: string, ref: string, path: string) {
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

export async function readDesignImage(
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

export async function readMessages(
	api: Dependencies['api'],
	{ actor, projectId, query }: { actor: Actor; projectId: string; query: MessageQuery }
): Promise<ThreadMessage[]> {
	const { entityId, commit, threadId } = query;
	const threads = await api.listThreads(actor, { projectId, entityId, commit });
	const thread = threads.find((t) => t.id === threadId);
	if (!thread) return hubFail('not-found');
	return hubMessages(thread);
}

export async function readRegistry(context: HubSourceContext) {
	return { commit: context.commit, units: await hubRecords(context) };
}

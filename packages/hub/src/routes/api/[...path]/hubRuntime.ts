// @harness-uid u_awgc7bxsts
import type { HubApiRuntime } from '../../../utils/networking-security/hubRuntime';
import { createCollaboration, createGitHubSource } from 'collaboration';
import { D1CollaborationRecordsAdapter } from '../../../adapters/planning-collaboration/D1CollaborationRecordsAdapter';
import type { HubEnv } from '../../../configs/development-tooling/hubEnvConfig';
import { HubProjectionService } from './hub-projection-service/HubProjectionService';
import {
	createHubAuth,
	createD1AuthStore
} from '../../../lib/verification-evidence/server/auth/auth';
import { hubCache } from './hubCache';
import { hubFail } from '../../../utils/development-tooling/hubJson';
import { hubRemote } from './hubRemote';

export function hubRuntime(env: HubEnv): HubApiRuntime {
	const auth = createHubAuth(env, env.DB ? createD1AuthStore(env.DB) : null);
	return {
		auth,
		projectOwnerId: env.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		remote: hubRemote(env),
		connect: () => {
			const { DB: db, HARNESS_COLLABORATION_OWNER: owner, HARNESS_COLLABORATION_REPO: name } = env;
			const repositoryId = Number(env.HARNESS_COLLABORATION_REPOSITORY_ID);
			const installationId = Number(env.HARNESS_COLLABORATION_INSTALLATION_ID);
			if (!positiveId(repositoryId) || !positiveId(installationId) || !owner || !name || !db)
				return hubFail('collaboration-disabled');
			const cache = hubCache(env.CACHE);
			const source = createGitHubSource({
				token: (input) => {
					if (
						input.installationId !== installationId ||
						input.repositoryIds.length !== 1 ||
						input.repositoryIds[0] !== repositoryId
					)
						return hubFail('repository-denied');
					return auth.token(input);
				}
			});
			const api = createCollaboration({
				repository: new D1CollaborationRecordsAdapter(db),
				source,
				cache,
				authorizeRepository: async (actor, id) => {
					if (id !== repositoryId) return hubFail('repository-denied');
					const repository = await auth.authorizeRepository(actor, id);
					return repository.installationId === installationId &&
						repository.owner.toLowerCase() === owner.toLowerCase() &&
						repository.name.toLowerCase() === name.toLowerCase()
						? repository
						: hubFail('repository-denied');
				}
			});
			return { api, projection: new HubProjectionService({ api, source, cache }) };
		}
	};
}

function positiveId(value: number): boolean {
	return Number.isSafeInteger(value) && value > 0;
}

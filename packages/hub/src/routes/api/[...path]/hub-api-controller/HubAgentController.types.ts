// @harness-uid u_pxp6bdo5z4
import type { AgentAuthority as Authority } from '../../../../lib/factories/AgentsServerFactory';
import type { ProjectSummary } from 'collaboration';
import type { Actor } from 'collaboration';
import type { CollaborationApi } from 'collaboration';
import type { HubProjectionService } from '../hub-projection-service/HubProjectionService';

/** Bound executors own repository mapping and run ownership. Deduplicate requestId per actor/project and reject conflicting payloads. */
export interface HubAgentPort {
	/** The one project a control-only connection is bound to. */
	project?: string;
	/** A control-only connection never starts or owns a process. The Worker owns durable reservations. */
	control?(input: Parameters<HubAgentPort['execute']>[0], requestId: string): Promise<Response>;
	/** Resolve the owned current run or reserved start from authenticated state.
	 * Replay only the stored receipt for an identical actor/project/request and payload.
	 * execute must atomically deduplicate across workers and compare the current run before IO. */
	runScope?(
		input: Parameters<HubAgentPort['execute']>[0],
		requestId: string
	): Promise<(Authority & { receipt?: unknown }) | null>;
	available(project: ProjectSummary): Promise<boolean>;
	/** Cancel only this actor’s runs of this project when membership is revoked. */
	revoke(actorId: string, projectId: string): Promise<void>;
	execute(input: {
		project: ProjectSummary;
		actor: Actor;
		method: string;
		payload: unknown;
		intent?: Readonly<
			Pick<
				Authority,
				'actor' | 'account' | 'host' | 'task' | 'run' | 'correlation' | 'position'
			> & { action: Authority['allowed'][number] }
		>;
		/** Recheck immediately before queued work and while running; revoke must cancel that run. */
		authorize(): Promise<void>;
	}): Promise<unknown>;
}

export interface Context {
	api: CollaborationApi;
	projection: HubProjectionService;
	actor: Actor;
	request: Request;
	projectId: string;
	executor?: HubAgentPort;
}

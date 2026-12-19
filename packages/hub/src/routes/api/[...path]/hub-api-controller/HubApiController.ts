// @harness-uid u_fypq7d6v2c
import type { Context } from './HubApiController.types';
import {
	collection,
	listProjects,
	manageMembers,
	readProject
} from '../../../../lib/factories/ProjectsServerFactory';
import { readParts } from '../../../../lib/factories/PartsServerFactory';
import type { Actor, AddCommentInput } from 'collaboration';
import type { HubApiRuntime } from '../../../../utils/networking-security/hubRuntime';
import { HubAgentController } from './HubAgentController';
import { HubRemoteController } from './HubRemoteController';
import { hubBody, hubHttp } from '../../../../utils/networking-security/hub-http/hubHttp';
import { hubHttpFailure, hubQuery } from './hubHttp';
import { hubFail } from '../../../../utils/development-tooling/hubJson';
import { hubEvidenceRead } from './hubEvidenceRead';
import { hubDesignCanvasRead } from './hubDesignCanvasRead';

export class HubApiController {
	constructor(private runtime: HubApiRuntime) {}
	async handle(request: Request): Promise<Response> {
		try {
			const auth = await this.runtime.auth.handle(request);
			if (auth) return auth;
			const parts = requestParts(request);
			if (parts[0] === 'api' && parts[1] === 'remote') return await this.remote(request);
			const actor = await this.runtime.auth.actor(request);
			if (!actor) return hubHttp({ error: 'session-required' }, 401);
			return await this.projects(request, actor);
		} catch (error) {
			return hubHttpFailure(error);
		}
	}
	private async remote(request: Request): Promise<Response> {
		const { auth, remote } = this.runtime;
		const session = auth.session ? await auth.session(request) : null;
		const actor = auth.session ? session?.actor : await auth.actor(request);
		if (!actor) return hubHttp({ error: 'session-required' }, 401);
		return new HubRemoteController(remote).handle(request, actor, session);
	}

	private async projects(request: Request, actor: Actor) {
		const parts = requestParts(request);
		if (!isProjectsRoute(parts)) return hubHttp({ error: 'not-found' }, 404);
		const projectId = parts[2] ?? '';
		if (!projectId && request.method === 'GET') return listProjects(this.runtime, actor);
		const { api, projection } = this.runtime.connect();
		if (!projectId) return collection({ api, request, actor });
		const context = { api, projection, actor, request, projectId, executor: this.runtime.agent };
		return this.project(context, parts);
	}
	private async project(context: Context, parts: string[]) {
		if (!/^[a-f0-9-]{36}$/.test(context.projectId)) return hubFail('invalid-input');
		if (parts[3] === 'agent')
			return new HubAgentController({ ...context, executor: this.runtime.agent }).handle();
		if (['evidence', 'artifact'].includes(parts[3])) return hubEvidenceRead(context, parts[3]);
		if (context.request.method === 'GET') {
			if (parts.length > 4) return hubHttp({ error: 'not-found' }, 404);
			const operation = parts[3] ?? '';
			if (operation === 'designs') return hubDesignCanvasRead(context);
			if (!operation || operation === 'members') return readProject(context, operation);
			return readParts(context, operation, hubQuery);
		}
		return mutateProject(context, parts.slice(3));
	}
}

async function mutateProject(c: Context, parts: string[]): Promise<Response> {
	const { api, actor, projectId, request } = c,
		operation = parts[0];
	if (['runs', 'plans', 'approve', 'changes'].includes(operation))
		return hubHttp({ error: 'hosted-execution-denied' }, 403);
	const body = await hubBody(request);
	if (request.method === 'POST' && operation === 'comments') {
		if (body.projectId !== undefined && body.projectId !== projectId)
			return hubFail('invalid-input');
		return hubHttp(
			await api.addComment(actor, { ...body, projectId } as unknown as AddCommentInput),
			201
		);
	}
	return manageMembers(c, { parts, body });
}

function requestParts(request: Request) {
	return new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
}

function isProjectsRoute(parts: string[]): boolean {
	return parts[0] === 'api' && parts[1] === 'projects';
}

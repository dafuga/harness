import { env } from '$env/dynamic/private';
import { executeListProjects } from '../../../../../../output/built-factories/ListProjects/steps/list-projects/list-projects';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { projectsActionAdapter } from '../../../lib/projects-sessions/projectsData';
import { hubRouteShell } from '../../../utils/networking-security/hub-route-shell/hubRouteShell';
import type { HubRouteOptions } from '../../../utils/networking-security/hub-route-shell/hubRouteShell.types';
import type { HubApiRuntime } from '../../../utils/networking-security/hubRuntime';
import { hubRuntime } from '../[...path]/hubRuntime';

/** Thin GET /api/projects handler running hubRouteShell + the built ListProjects factory. */
export function handleListProjects(
	request: Request,
	platformEnv?: App.Platform['env'],
	overrides?: { runtime?: HubApiRuntime; shell?: Pick<HubRouteOptions, 'sessions' | 'rateLimit'> }
): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platformEnv });
	const runtime = overrides?.runtime ?? hubRuntime(config);
	return hubRouteShell(
		request,
		{ method: 'GET', auth: 'session', env: config, ...overrides?.shell },
		async ({ actor }) => {
			const result = await executeListProjects(
				{},
				{ projects: projectsActionAdapter(runtime, actor!) }
			);
			return result.projects;
		}
	);
}

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeSnapshot } from './projectSnapshot';

export async function stageExplorer(worktree: string) {
	const api = join(worktree, 'packages/hub/src/routes/api/preview-explorer/[...path]');
	mkdirSync(api, { recursive: true });
	await writeSnapshot(join(api, 'snapshot.server.json'));
	writeFileSync(
		join(api, '+server.ts'),
		`
import {env} from '$env/dynamic/private';
import {hubEnvConfig} from '../../../../configs/development-tooling/hubEnvConfig';
import {overviewSessions} from '../../tracker-overview/trackerOverviewPolicy';
import {serveProjects} from '$lib/preview/github-explorer/serveProjects';
import snapshot from './snapshot.server.json';
import type {RequestHandler} from './$types';
export const GET:RequestHandler=({request,platform})=>{
 const config=hubEnvConfig({...env,...platform?.env});
 return serveProjects(request,{
 environment:config.HARNESS_ENVIRONMENT,
 owner:config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
 resolve:async request=>overviewSessions(config)?.resolve(request)??null,
 snapshot:()=>snapshot
 });
};
`
	);
}

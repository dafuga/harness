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
import {createHubRouteSessions} from '../../../../utils/networking-security/hub-route-shell/hubRouteSession';
import {hubRemote} from '../../[...path]/hubRemote';
import {serveProjects} from '$lib/preview/github-explorer/serveProjects';
import snapshot from './snapshot.server.json';
import type {RequestHandler} from './$types';
export const fallback:RequestHandler=({request,platform})=>{
 const config=hubEnvConfig({...env,...platform?.env});
 return serveProjects(request,{
 environment:config.HARNESS_ENVIRONMENT,
 resolve:async request=>createHubRouteSessions(config)?.resolve(request)??null,
 linked:async id=>{
  const remote=hubRemote(config);
  if(!remote) throw Error('No directory');
  const computers=await remote.relay.computers({id},true);
  return computers.length>0;
 },
 snapshot:()=>snapshot
 });
};
`
	);
}

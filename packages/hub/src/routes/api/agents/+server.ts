// @harness-generated operation-api-v1
import { handleReadAgents } from './handleReadAgents';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ request, platform }) =>
	handleReadAgents(request, platform?.env);

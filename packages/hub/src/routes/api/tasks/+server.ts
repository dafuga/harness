// @harness-generated tasks-api-v1
import { handleTasks } from './handleTasks';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ request, params, platform }) =>
	handleTasks(request, 'list', undefined, platform?.env);

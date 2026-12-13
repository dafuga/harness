// @harness-generated tasks-api-v1
import { handleTasks } from '../../handleTasks';
import type { RequestHandler } from './$types';
export const POST: RequestHandler = ({ request, params, platform }) =>
	handleTasks(request, 'control', params.taskId, platform?.env);

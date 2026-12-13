// @harness-generated tasks-api-v1
import { handleTasksProjection } from '../handleTasksProjection';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = ({ request, platform }) =>
	handleTasksProjection(request, platform?.env);

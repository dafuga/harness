// @harness-generated operation-api-v1
import { handleReadReminders } from './handleReadReminders';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ request, platform }) =>
	handleReadReminders(request, platform?.env);

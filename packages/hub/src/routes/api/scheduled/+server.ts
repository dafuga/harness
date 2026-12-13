// @harness-generated operation-api-v1
import { handleReadScheduled } from './handleReadScheduled';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ request, platform }) =>
	handleReadScheduled(request, platform?.env);

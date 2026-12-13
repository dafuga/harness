// @harness-generated operation-api-v1
import { handleReadRequests } from './handleReadRequests';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ request, platform }) =>
	handleReadRequests(request, platform?.env);

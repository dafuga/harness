import { handleSyncHubTables } from './handleSyncHubTables';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ request, platform }) =>
	handleSyncHubTables(request, platform?.env);

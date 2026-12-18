import type { PhoneReplicaCaller, PhoneReplicaRouteContext } from './phoneReplica.types';
import { PhoneReplicaService } from './PhoneReplicaService';

const service = new PhoneReplicaService();

/**
 * Self-contained route handler for B1 shared router integration:
 * handles GET /phone-replica/v1 and POST /phone-replica/v1/write under the 'phone-replica' job fence.
 */
export function routePhoneReplica(
	input: {
		request: Request;
		pathAndQuery: string;
		body: string;
		caller: PhoneReplicaCaller;
	},
	context: PhoneReplicaRouteContext
): Promise<Response> | undefined {
	const { request, pathAndQuery, body, caller } = input;
	const queryStart = pathAndQuery.indexOf('?');
	const path = queryStart < 0 ? pathAndQuery : pathAndQuery.slice(0, queryStart);
	if (request.method === 'GET' && path === '/phone-replica/v1') {
		const query = new URLSearchParams(queryStart < 0 ? '' : pathAndQuery.slice(queryStart));
		return service.pull(query, caller, context);
	}
	if (request.method === 'POST' && path === '/phone-replica/v1/write') {
		const scope = request.headers.get('x-tracker-phone-scope') ?? '';
		return service.write(body, scope, caller, context);
	}
	return undefined;
}

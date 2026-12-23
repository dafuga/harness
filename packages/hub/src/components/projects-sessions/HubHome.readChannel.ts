// @harness-uid u_anoq5lf3b7
import { coalesced } from '$reports/lib/projects-sessions/realtime/coalesced';
import { LinkedHomeService } from '../../services/networking-security/LinkedHomeService';
import { readHome, selectSnapshot, pageApi } from './hubHomeClient';
import type { HubHomeReadOptions, LinkedHomeSession } from './hubHomeReads.types';
function storedReader(
	options: HubHomeReadOptions,
	closed: () => boolean,
	grant: (fields: string[] | undefined) => void
) {
	const { actor, api } = options;
	return coalesced(async () => {
		const reader = actor();
		if (!reader || closed()) return;
		const answer = await readHome(api, options.page);
		const result =
			answer.actorId && reader !== answer.actorId ? { granted: false, snapshot: null } : answer;
		if (!closed() && reader === actor()) {
			grant(result.granted ? answer.fields : undefined);
			options.home(result);
		}
	});
}
function hostApi(options: HubHomeReadOptions, scoped: HubHomeReadOptions) {
	const { api } = options;
	const linkedApi: HubHomeReadOptions['api'] = options.page
		? {
				...api,
				get: (path, query) =>
					path === '/api/remote/hosts' ? scoped.api.get(path, query) : api.get(path, query)
			}
		: api;

	return linkedApi;
}
export function readChannel(options: HubHomeReadOptions) {
	const { actor } = options;
	let linkedHome: LinkedHomeSession | undefined;
	let closed = false;
	let fields: string[] | undefined;
	const stored = storedReader(
		options,
		() => closed,
		(grant) => (fields = grant)
	);
	const scoped = options.page ? { ...options, api: pageApi(options.page) } : options;
	const linkedApi = hostApi(options, scoped);
	const linked = coalesced(async () => {
		const reader = actor();
		if (!reader || closed) return;
		if (options.page && !fields?.length) {
			options.linked({ linked: 0, answered: 0, unlisted: true, snapshot: null });
			return;
		}
		if (linkedHome?.actor !== reader) {
			linkedHome?.service.close();
			linkedHome = { actor: reader, service: new LinkedHomeService(linkedApi, reader) };
		}
		const result = await linkedHome.service.read();
		if (!closed && reader === actor()) {
			if (options.page)
				options.linked({
					...result,
					snapshot: result.snapshot && fields ? selectSnapshot(result.snapshot, fields) : null
				});
			else options.linked(result);
		}
	});

	return {
		stored,
		linked,
		scoped,
		get session() {
			return linkedHome;
		},
		close() {
			closed = true;
			linkedHome?.service.close();
			linkedHome = undefined;
		}
	};
}

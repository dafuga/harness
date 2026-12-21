// @harness-uid u_g7kdpz7bel
import type { TrackerItemReadRepository } from '../../repositories/projects-sessions/TrackerItemReadRepository';
import {
	readHomeDetails,
	readHomeItems
} from '../../repositories/projects-sessions/tracker-item-read-repository/readHomeItems';
import { readHiddenTrackerItems } from '../../repositories/projects-sessions/tracker-item-read-repository/readHiddenTrackerItems';
import { checkTrackerItem } from '../../utils/projects-sessions/checkTrackerItem';
import { readTrackerMachineEndpoint } from './tracker-local-api-service/readTrackerMachineEndpoint';
import { readTrackerAttachmentEndpoint } from './tracker-local-api-service/readTrackerAttachmentEndpoint';
import {
	trackerFailureResponse,
	trackerResponse
} from './tracker-local-api-service/trackerLocalResponse';
import { writeTrackerItem } from './tracker-local-api-service/writeTrackerItem';
import { phoneReplicaResponse } from './tracker-local-api-service/trackerPhoneReplicaResponse';
import { trackerSpecialResponse } from './tracker-local-api-service/trackerLocalSpecialRoutes';
import type { TrackerLocalApiOptions } from './TrackerLocalApiService.types';
import {
	readTrackerItemDetail,
	readTrackerRunEndpoint
} from './tracker-local-api-service/readTrackerRunEndpoint';
import type { TrackerPersistenceService } from './TrackerPersistenceService';

/** Handles core item requests for the loopback listener over its shared Tracker journal. */
export class TrackerLocalApiService {
	constructor(
		private readonly store: TrackerPersistenceService,
		private readonly items: TrackerItemReadRepository,
		private readonly options: TrackerLocalApiOptions = {}
	) {}

	async handle(request: Request): Promise<Response> {
		try {
			const url = new URL(request.url);
			const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
			const phone = phoneReplicaResponse(request, url, {
				replica: this.options.phoneReplica,
				respond: trackerResponse
			});
			if (phone) return await phone;
			const special = trackerSpecialResponse(request, parts, {
				store: this.store,
				items: this.items,
				options: this.options
			});
			if (special) return await special;
			if (request.method === 'GET') {
				const read = this.read(parts, Object.fromEntries(url.searchParams));
				if (read) return read;
			}
			if (parts[0] === 'items' && parts.length <= 3) {
				const write = await writeTrackerItem(request, parts, {
					store: this.store,
					items: this.items,
					options: this.options
				});
				if (write) return write;
			}
			return trackerResponse(404, { error: `no route ${request.method} ${url.pathname}` });
		} catch (error) {
			if (error instanceof URIError) return trackerResponse(400, { error: 'invalid item path' });
			return trackerFailureResponse(error);
		}
	}

	private read(parts: string[], query: Record<string, string>): Response | undefined {
		switch (parts[0]) {
			case 'items': {
				const response = this.readItems(parts, query);
				if (response) return response;
				break;
			}
			case 'check': {
				const now = this.store.now();
				return trackerResponse(
					200,
					checkTrackerItem(this.items.candidates(now), query.text, { agent: query.agent, now })
				);
			}
			case 'digest':
				return trackerResponse(200, readDigestResponse(this.items, this.options, query));
		}
		const home = this.readHome(parts.join('/'), query.ids);
		if (home) return home;
		const machine = readTrackerMachineEndpoint(parts, query, this.options.machines);
		if (machine) return trackerResponse(machine.status, machine.body);
		const run = readTrackerRunEndpoint(parts, query, { ...this.options, items: this.items });
		return run === undefined ? undefined : trackerResponse(200, run);
	}
	private readHome(path: string, ids = '') {
		if (path === 'home-items' || path === 'reminder-items')
			return trackerResponse(200, readHomeItems(this.store.database, path === 'reminder-items'));
		if (path === 'home-details')
			return trackerResponse(200, {
				items: readHomeDetails(this.items, ids),
				hidden: readHiddenTrackerItems(this.store.database)
			});
		if (path === 'hidden-items')
			return trackerResponse(200, readHiddenTrackerItems(this.store.database));
		return undefined;
	}
	private readItems(parts: string[], query: Record<string, string>): Response | undefined {
		if (parts.length === 1)
			return trackerResponse(200, this.items.list(query, this.options.now?.()));
		if (parts.length === 2)
			return trackerResponse(200, readTrackerItemDetail(this.items.get(parts[1]), this.options));
		const attached = readTrackerAttachmentEndpoint(this.items, parts);
		if (attached) return trackerResponse(attached.status, attached.body);
		if (parts.length === 3 && parts[2] === 'history' && this.options.recurring)
			return this.readHistory(parts[1], query.limit);
		return undefined;
	}

	private readHistory(id: string, rawLimit?: string): Response {
		const recurring = this.options.recurring;
		if (recurring?.role === 'spoke')
			return trackerResponse(409, {
				error: 'run tracker history on the box (the hub keeps the run history)'
			});
		const limit = Number(rawLimit) || 50;
		if (!Number.isSafeInteger(limit))
			return trackerResponse(400, { error: 'invalid history limit' });
		const item = this.items.resolve(id);
		return trackerResponse(200, recurring?.history?.(item.id, limit) ?? []);
	}
}

function readDigestResponse(
	items: TrackerItemReadRepository,
	options: TrackerLocalApiOptions,
	query: Record<string, string>
) {
	const now = options.now?.() ?? Date.now();
	const brief = query.brief === '1' || query.brief === 'true';
	if (query.format === 'text') return items.digestText(now, options.timeZone, brief);
	return brief ? items.digestBrief(now, options.timeZone) : items.digest(now, options.timeZone);
}

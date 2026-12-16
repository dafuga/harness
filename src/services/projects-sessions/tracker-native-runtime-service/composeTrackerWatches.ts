// @harness-uid u_bl6xl2h4a3
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../repositories/projects-sessions/TrackerWatchRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { TrackerWatchService } from '../TrackerWatchService';

import { createHash } from 'node:crypto';
import { TrackerAdapterLeaseAdapter } from '../../../adapters/projects-sessions/TrackerAdapterLeaseAdapter';
import { TrackerGmailWatchAdapter } from '../../../adapters/projects-sessions/TrackerGmailWatchAdapter';
import {
	controlledTrackerExecutable,
	runTrackerHostCommand
} from '../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerWatchPollService } from '../TrackerWatchPollService';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerHostEffects } from './nativeTrackerHostEffects.types';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';

export function composeTrackerWatches(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	now: () => number
): TrackerWatchService {
	const repository = new TrackerWatchRepository(store.database);
	repository.initialize();
	return new TrackerWatchService(store, items, repository, { now });
}

const account = 'danielfugere28@gmail.com';
const driver = '/Users/danielfugere/.local/libexec/tracker-gmail-readonly';

async function readAccessToken(signal: AbortSignal) {
	if (controlledTrackerExecutable(driver) !== driver) throw new Error('Unexpected Gmail driver');
	const result = await runTrackerHostCommand(driver, [], signal, { maxBuffer: 8192 });
	if (result.code || result.stderr) throw new Error('Gmail binding unavailable');
	return result.stdout;
}

export function composeGmailWorker(
	runtime: TrackerNativeRuntimeService,
	pin: TrackerHostEffects['gmailWatch']
): TrackerNativeRuntimeService['gmailWorker'] {
	const { role, store, dispatch, now, hostEffectsHeld } = runtime;
	if (
		!pin?.enabled ||
		role !== 'hub' ||
		store.node !== 'daniel-primary-mbp' ||
		hostEffectsHeld ||
		!dispatch
	)
		return undefined;
	const repo = new TrackerWatchRepository(store.database);
	const items = new TrackerItemReadRepository(store.database, now);
	const runs = new TrackerRunReadRepository(store.database, store.node);
	const key = 'gmail_pending_' + pin.watchId;
	const pending = () => JSON.parse(store.getMeta(key) ?? '[]') as string[];
	const watches = new TrackerWatchService(store, items, repo, {
		now,
		queueReply(watch, id) {
			const token = createHash('sha256')
				.update(watch.id + ':' + id)
				.digest('hex');
			store.writeMeta({ [key]: JSON.stringify([...pending(), token]) });
		}
	});
	const poller = gmailPoller(store, pin, repo, watches);
	return async (signal: AbortSignal) => {
		const result = await poller.pollOnce(signal);
		signal.throwIfAborted();
		if (!result.leased) return;
		const watch = repo.find(pin.watchId);
		if (!watch || watch.state === 'cancelled' || watch.state === 'paused') return;
		if (result.errors.length) reportOutage(store, watch.itemId);

		const token = pending()[0];
		if (!token) return;
		const item = items.get(watch.itemId);
		const consumed =
			item.auto === token || runs.list({ itemId: item.id }).some((run) => run.auto_token === token);
		if (!consumed) {
			const launch = await dispatch.request(item.id, {
				source: 'automatic',
				token,
				unchangedSince: now()
			});
			if (launch.status !== 'requested') return;
		}
		store.commitLocal(() => {
			const queue = pending();
			if (queue[0] === token) store.writeMeta({ [key]: JSON.stringify(queue.slice(1)) });
			return { result: undefined };
		});
	};
}

function reportOutage(store: TrackerPersistenceService, itemId: string) {
	if (store.getMeta('gmail_outage') === '1') return;
	const at = store.now();
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind: 'gmail-watch',
			reason: 'Gmail reply checks failed. Tracker will retry.',
			identity: String(at),
			persist: () => store.writeMeta({ gmail_outage: '1' })
		},
		at
	);
}

function gmailPoller(
	store: TrackerPersistenceService,
	pin: NonNullable<TrackerHostEffects['gmailWatch']>,
	repo: TrackerWatchRepository,
	watches: TrackerWatchService
) {
	const adapter = new TrackerGmailWatchAdapter({
		account,
		readAccessToken,
		isActive(id, thread) {
			if (id !== pin.watchId || thread !== pin.threadId) return false;
			const watch = repo.find(id);
			return (
				watch?.state === 'active' &&
				watch.account === account &&
				watch.criteria.threadId === thread &&
				watch.criteria.sender === pin.peer
			);
		}
	});
	return new TrackerWatchPollService(repo, watches, {
		now: store.now,
		lease: new TrackerAdapterLeaseAdapter(store.node, pin.leaseFile),
		adapters: [
			{
				channel: 'gmail',
				async poll(active, signal) {
					const result = await adapter.poll(active, signal);
					if (result.cursors[pin.watchId] && store.getMeta('gmail_outage') === '1')
						store.writeMeta({ gmail_outage: '0' });
					return result;
				}
			}
		]
	});
}

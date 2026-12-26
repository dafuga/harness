import { rehearsalReceiver } from '../protocol/workerSchedule';
import { JobFence } from '../store/jobFence';
import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import type {
	ChiefAlertsServiceOptions,
	ChiefAlertStatus,
	ChiefFetch,
	ChiefInboxItem,
	ChiefJobFence,
	ChiefTickResult,
	ChiefWebhookConfig
} from './chiefAlerts.types';
import {
	deleteChiefMeta,
	ensureChiefSchema,
	readChiefMeta,
	writeChiefMeta
} from './chiefAlertsSchema';
import { ackChiefInbox, readChiefInbox, readChiefStatus } from './chiefInbox';
import { scanChiefWork } from './chiefScanner';
import { drainChiefOutbox, nextChiefAlarmAt } from './chiefWebhookSender';
import { SqlChiefJobFence } from './SqlChiefJobFence';

const defaultDigestIntervalMs = 30 * 60_000;
const defaultRetryMs = 30_000;
const defaultTimeoutMs = 15_000;

/** Read Chief of Staff alert/digest/webhook settings from Worker env vars. */
export function readChiefConfig(env: TrackerHubEnv): ChiefWebhookConfig {
	const receiver = rehearsalReceiver(env);
	return {
		rehearsalFetch: receiver ? (url, init) => receiver.fetch(url, init) : undefined,
		url: receiver
			? 'https://tracker-sink.invalid/chief'
			: nonEmptyString(env.TRACKER_CHIEF_WEBHOOK_URL),
		bearer: receiver ? undefined : nonEmptyString(env.TRACKER_CHIEF_WEBHOOK_BEARER),
		digestIntervalMs: positiveInt(env.TRACKER_CHIEF_DIGEST_INTERVAL_MS, defaultDigestIntervalMs),
		retryMs: positiveInt(env.TRACKER_CHIEF_RETRY_MS, defaultRetryMs),
		timeoutMs: positiveInt(env.TRACKER_CHIEF_TIMEOUT_MS, defaultTimeoutMs),
		jobsNode: nonEmptyString(env.TRACKER_JOBS_NODE)
	};
}

/** Runs fenced Chief of Staff alerts, digests, outbound webhooks, and client pickup inside DO. */
export class ChiefAlertsService {
	readonly #storage: DurableObjectStorage;
	readonly #node: string;
	readonly #config: ChiefWebhookConfig;
	readonly #fence: ChiefJobFence;
	readonly #now: () => number;
	readonly #fetchImpl: ChiefFetch;
	#tail: Promise<void> = Promise.resolve();

	constructor(options: ChiefAlertsServiceOptions) {
		this.#storage = options.storage;
		this.#node = options.node;
		this.#config = options.config;
		this.#now = options.now ?? Date.now;
		this.#fetchImpl =
			options.fetchImpl ?? options.config.rehearsalFetch ?? ((url, init) => fetch(url, init));
		ensureChiefSchema(this.#storage);
		this.#fence = options.fence ?? createDefaultFence(this.#storage, this.#now, options.config);
	}

	tick(options: { forceDigest?: boolean } = {}): Promise<ChiefTickResult> {
		const run = this.#tail.then(() => this.runTick(options));
		this.#tail = run.then(
			() => undefined,
			() => undefined
		);
		return run;
	}

	private async runTick(options: { forceDigest?: boolean }): Promise<ChiefTickResult> {
		const scanned = this.#fence.run('chief', (sql, now, generation) => ({
			generation,
			enqueued: scanChiefWork({
				sql,
				node: this.#node,
				now,
				generation,
				hasWebhook: Boolean(this.#config.url),
				digestIntervalMs: this.#config.digestIntervalMs,
				forceDigest: options.forceDigest
			})
		}));
		if (!scanned) return skippedTick(this.#fence.state('chief').generation);
		const drained = await drainChiefOutbox({
			fence: this.#fence,
			config: this.#config,
			node: this.#node,
			fetchImpl: this.#fetchImpl
		});
		const nextAlarm = await this.scheduleNextAlarm(scanned.generation);
		return {
			ok: true,
			ran: true,
			generation: scanned.generation,
			enqueued: scanned.enqueued,
			delivered: drained.delivered,
			failed: drained.failed,
			next_alarm_at: nextAlarm
		};
	}

	onAlarm(): Promise<ChiefTickResult> {
		return this.tick();
	}

	pickup(options: { since: number; limit: number; includeAcked: boolean }): ChiefInboxItem[] {
		return readChiefInbox(this.#storage.sql, options);
	}

	ack(ids: readonly string[], by: { peer: string; ownKey: boolean }): number {
		return ackChiefInbox(this.#storage, ids, by, this.#now());
	}

	pause(by: string): void {
		this.#storage.transactionSync(() => {
			if (!readChiefMeta(this.#storage.sql, 'paused_at')) {
				writeChiefMeta(this.#storage.sql, 'paused_at', String(this.#now()));
				writeChiefMeta(this.#storage.sql, 'paused_by', by);
			}
		});
	}

	async resume(): Promise<ChiefTickResult> {
		const now = this.#now();
		this.#storage.transactionSync(() => {
			deleteChiefMeta(this.#storage.sql, 'paused_at');
			deleteChiefMeta(this.#storage.sql, 'paused_by');
			this.#storage.sql.exec(
				"UPDATE chief_outbox SET next_at = ?, attempts = 0 WHERE status = 'pending'",
				now
			);
		});
		return this.tick();
	}

	status(): ChiefAlertStatus {
		return readChiefStatus(this.#storage.sql, this.#fence.state('chief'));
	}

	async scheduleIfWorkerOwned(): Promise<void> {
		if (this.#fence.state('chief').owner !== 'worker') return;
		const existing = await this.#storage.getAlarm();
		if (existing === null) {
			await this.#storage.setAlarm(this.#now() + 10);
		}
	}

	private async scheduleNextAlarm(generation: number): Promise<number | null> {
		if (!this.#fence.verifyWorker('chief', generation)) return null;
		const nextAt = nextChiefAlarmAt(this.#storage.sql);
		if (nextAt !== null) {
			await this.#storage.setAlarm(Math.max(nextAt, this.#now() + 10));
		}
		return nextAt;
	}
}

function createDefaultFence(
	storage: DurableObjectStorage,
	now: () => number,
	config: ChiefWebhookConfig
): ChiefJobFence {
	return new SqlChiefJobFence(storage, new JobFence(storage, now, config.jobsNode), now);
}

function skippedTick(generation: number): ChiefTickResult {
	return {
		ok: true,
		ran: false,
		generation,
		enqueued: 0,
		delivered: 0,
		failed: 0,
		next_alarm_at: null
	};
}

function nonEmptyString(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function positiveInt(value: unknown, fallback: number): number {
	const parsed = typeof value === 'number' ? value : Number(value);
	return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

import type {
	MockBackupBucketHandle,
	MockBackupBucketOptions,
	MockBackupFault,
	MockBucketState
} from './backupInternal.types';
import type {
	TrackerBackupBucket,
	TrackerBackupListResult,
	TrackerBackupObjectBody
} from './backupTypes';

export type { MockBackupBucketHandle, MockBackupBucketOptions, MockBackupFault };

const forbiddenBucketPattern = /(^|[-_])(prod|production|live)([-_]|$)/i;

/** Guard that mock mode can only run under test/Vitest and never against a production bucket. */
export function assertMockBackupAllowed(options: {
	mock: boolean;
	bucketName?: string;
	env?: Readonly<Record<string, string | undefined>>;
}): void {
	const runtimeEnv = options.env ?? readRuntimeEnv();
	if (options.mock !== true || runtimeEnv.NODE_ENV !== 'test' || runtimeEnv.VITEST !== 'true') {
		throw new Error('Tracker backup MOCK requires Vitest in test mode');
	}
	if (options.bucketName && forbiddenBucketPattern.test(options.bucketName)) {
		throw new Error(`Tracker backup MOCK refused production bucket name: ${options.bucketName}`);
	}
}

/** Guard that isolated test R2 operations never target a production bucket name. */
export function assertNonProductionBucket(bucketName: string): void {
	if (!bucketName.trim() || forbiddenBucketPattern.test(bucketName)) {
		throw new Error(`refused production or empty R2 bucket name: ${bucketName}`);
	}
}

/** Deterministic in-memory R2 bucket adapter with fault injection and [MOCK] logging. */
export function createMockBackupBucket(options: MockBackupBucketOptions): MockBackupBucketHandle {
	assertMockBackupAllowed(options);
	const bucketName = options.bucketName ?? 'tracker-hub-backups-test-mock';
	assertNonProductionBucket(bucketName);
	const logs: string[] = [];
	const state: MockBucketState = {
		store: new Map(),
		calls: [],
		fault: 'none',
		faultPrefix: '',
		log(message: string) {
			const line = `[MOCK] Tracker backup (${bucketName}) ${message}`;
			logs.push(line);
			options.log?.(line);
		}
	};
	state.log('initialized offline R2 mock bucket');
	return {
		bucket: buildMockBucket(state),
		bucketName,
		logs,
		calls: state.calls,
		setFault(next, targetPrefix = '') {
			state.fault = next;
			state.faultPrefix = targetPrefix;
		},
		corruptObject(key, value) {
			state.store.set(key, { value });
		},
		keys: () => [...state.store.keys()].sort()
	};
}

function buildMockBucket(state: MockBucketState): TrackerBackupBucket {
	const matchesFault = (key: string) => !state.faultPrefix || key.startsWith(state.faultPrefix);
	return {
		async put(key, value, putOptions) {
			state.calls.push({ op: 'put', key });
			state.log(`put ${key} (${value.length}B, fault=${state.fault})`);
			if (state.fault === 'put-error' && matchesFault(key)) {
				throw new Error('MOCK R2 put failed: HTTP 503');
			}
			if (state.fault === 'partial-write' && matchesFault(key)) {
				const truncated = value.slice(0, Math.max(1, Math.floor(value.length / 2)));
				state.store.set(key, { value: truncated, customMetadata: putOptions?.customMetadata });
				return { key, size: truncated.length };
			}
			state.store.set(key, { value, customMetadata: putOptions?.customMetadata });
			if (state.fault === 'lost-ack' && matchesFault(key)) {
				throw new Error('MOCK R2 put acknowledgement timeout');
			}
			return { key, size: value.length };
		},
		async get(key): Promise<TrackerBackupObjectBody | null> {
			state.calls.push({ op: 'get', key });
			const entry = state.store.get(key);
			if (!entry) return null;
			const body =
				state.fault === 'corrupt-read' && matchesFault(key) ? `${entry.value}CORRUPT` : entry.value;
			return {
				key,
				size: body.length,
				customMetadata: entry.customMetadata,
				text: async () => body
			};
		},
		async list(listOptions): Promise<TrackerBackupListResult> {
			const prefix = listOptions?.prefix ?? '';
			state.calls.push({ op: 'list', key: prefix });
			const objects = [...state.store.entries()]
				.filter(([key]) => key.startsWith(prefix))
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, entry]) => ({ key, size: entry.value.length }));
			return { objects };
		},
		async delete(keys) {
			const list = Array.isArray(keys) ? keys : [keys];
			for (const key of list) {
				state.calls.push({ op: 'delete', key });
				state.log(`delete ${key}`);
				state.store.delete(key);
			}
		}
	};
}

function readRuntimeEnv(): Readonly<Record<string, string | undefined>> {
	const globalRecord = globalThis as unknown as {
		process?: { env?: Record<string, string | undefined> };
	};
	return globalRecord.process?.env ?? {};
}

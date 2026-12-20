import type { z } from 'zod';
import type { recorderOptionsSchema } from './record-platform-release';

export type RecorderOptions = z.infer<typeof recorderOptionsSchema>;

export interface ReleasePayload {
	readonly version?: string | null;
	readonly build?: string | null;
	readonly recordedAt: string;
	readonly status?: string | null;
	readonly appStoreUnavailable?: boolean;
	readonly idempotencyKey: string;
}
export type TryRecordResult =
	| { skipped: true; reason: string }
	| {
			skipped: false;
			ok: true;
			result: { url: string; payload: ReleasePayload; status: number; dryRun: boolean };
	  }
	| { skipped: false; ok: false; error: string };

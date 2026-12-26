// @harness-uid u_thrlgr4nxc
import type { QuotaTranscriptFileStamp } from './readQuotaTranscriptUsage.types';

export interface QuotaIncrementalReadOptions {
	cutoff: number;
	cached?: { stamp: QuotaTranscriptFileStamp; offset: number; partial: string };
	signal?: AbortSignal;
}

export type QuotaIncrementalReadResult =
	| { status: 'stale' | 'unchanged' }
	| {
			status: 'read';
			stamp: QuotaTranscriptFileStamp;
			offset: number;
			partial: string;
			reset: boolean;
	  };

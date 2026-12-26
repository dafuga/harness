import type { SpeechQuotaResult } from '../../routes/api/speech/speechUsageStore.types';

export type SpeechHoldOutcome =
	| { ok: true; seconds: number; quota: SpeechQuotaResult }
	| { ok: false; kind: 'invalid' }
	| { ok: false; kind: 'actor-cap'; usedSeconds: number }
	| { ok: false; kind: 'shared-cap'; usedSeconds: number };

export type AvailableOutcome =
	| { ok: true; available: number }
	| { ok: false; kind: 'actor-cap' | 'shared-cap'; usedSeconds: number };

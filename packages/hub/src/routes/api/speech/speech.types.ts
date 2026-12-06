import type { RequestSessionService } from '../../../lib/verification-evidence/server/auth/request-session-service/RequestSessionService';
import type { HubEnvironment } from '../../../models/accounts-access/HubAuth.types';

export type SpeechErrorCode =
	| 'speech-mock-forbidden'
	| 'speech-unavailable'
	| 'origin-denied'
	| 'session-required'
	| 'invalid-input'
	| 'daily-cap-reached'
	| 'no-speech'
	| 'provider-auth-failed'
	| 'provider-rate-limited'
	| 'provider-unavailable'
	| 'provider-timeout';

export interface SpeechTranscribeInput {
	audio: File;
	durationSeconds: number;
	lang?: string;
	fixture?: string;
}

export interface SpeechTranscribeResult {
	text: string;
	mock: boolean;
}

export interface SpeechTranscriptionProvider {
	transcribe(input: SpeechTranscribeInput): Promise<SpeechTranscribeResult>;
}

export interface SpeechPolicyDeps {
	environment?: HubEnvironment;
	mock: boolean;
	apiKey?: string;
	model?: string;
	dailyLimitSeconds?: number;
	origin?: string;
	sessions: Pick<RequestSessionService, 'resolve'> | null;
	db?: D1Database;
	now: number;
	log?: (message: string) => void;
	createLiveProvider?: (apiKey: string, model: string) => SpeechTranscriptionProvider;
}

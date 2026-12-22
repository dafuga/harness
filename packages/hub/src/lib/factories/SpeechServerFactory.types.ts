import type { RequestSessionService } from '../verification-evidence/server/auth/request-session-service/RequestSessionService';
import type { HubEnvironment } from '../../models/accounts-access/HubAuth.types';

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
	/** Measured by the provider. Never populated from multipart fields. */
	durationSeconds?: number;
	text: string;
	mock: boolean;
}

export interface SpeechTranscriptionProvider {
	transcribe(input: SpeechTranscribeInput): Promise<SpeechTranscribeResult>;
}

export type SpeechProviderName = 'soniox' | 'groq' | 'openai';

export interface ResolvedSpeechProvider {
	provider: SpeechTranscriptionProvider;
	providerName: SpeechProviderName | 'mock';
	model: string;
	mock: boolean;
}

export interface SpeechPolicyDeps {
	environment?: HubEnvironment;
	mock: boolean;
	provider?: SpeechProviderName;
	sonioxApiKey?: string;
	sonioxModel?: string;
	groqApiKey?: string;
	groqModel?: string;
	apiKey?: string;
	model?: string;
	dailyLimitSeconds?: number;
	/** The day's total for everyone except the owner. */
	sharedDailyLimitSeconds?: number;
	/** The owner counts only against their own daily limit. */
	ownerId?: string;
	origin?: string;
	sessions: Pick<RequestSessionService, 'resolve'> | null;
	db?: D1Database;
	now: number;
	log?: (message: string) => void;
	createLiveProvider?: (
		apiKey: string,
		model: string,
		provider: SpeechProviderName
	) => SpeechTranscriptionProvider;
}

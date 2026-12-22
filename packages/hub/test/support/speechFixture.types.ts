import type { SpeechProviderName } from '../../src/lib/factories/SpeechServerFactory.types';

export interface SpeechHubOptions {
	environment?: 'local' | 'staging' | 'production';
	mock?: boolean;
	provider?: SpeechProviderName;
	sonioxApiKey?: string;
	sonioxModel?: string;
	groqApiKey?: string;
	groqModel?: string;
	apiKey?: string;
	dailyLimitSeconds?: number;
	sharedDailyLimitSeconds?: number;
}

export interface AudioPostFields {
	bytes?: Uint8Array<ArrayBuffer>;
	type?: string;
	durationSeconds?: number | string;
	lang?: string;
	fixture?: string;
	origin?: string;
}

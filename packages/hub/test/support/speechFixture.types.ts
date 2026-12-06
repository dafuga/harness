export interface SpeechHubOptions {
	environment?: 'local' | 'staging' | 'production';
	mock?: boolean;
	apiKey?: string;
	dailyLimitSeconds?: number;
}

export interface AudioPostFields {
	bytes?: Uint8Array<ArrayBuffer>;
	type?: string;
	durationSeconds?: number | string;
	lang?: string;
	fixture?: string;
	origin?: string;
}

// @harness-uid u_cg6yyfv7ve
import type { YouTubeMockCase } from './youtube-read-adapter/mockYouTubeFixtures';

export interface YouTubeMockAdapterOptions {
	development: boolean;
	mock: boolean;
	env?: Readonly<Record<string, string | undefined>>;
	mockCase?: YouTubeMockCase;
	now?: () => number;
}

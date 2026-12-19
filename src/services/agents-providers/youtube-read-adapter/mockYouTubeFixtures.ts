import type {
	YouTubeCaptionProvenance,
	YouTubeRecommendation
} from '../../../core/agents-providers/mediaReadContracts.types';

export type YouTubeMockCase =
	| 'ok'
	| 'empty'
	| 'malformed'
	| 'consent-required'
	| 'signed-out'
	| 'throttled';

export interface MockCaptionTrack {
	language: string;
	provenance: YouTubeCaptionProvenance;
	text: string;
}

export interface MockYouTubeRawItem {
	videoId: string;
	title: string;
	channel: string;
	publishedAt?: string;
}

export const MOCK_YOUTUBE_RECOMMENDATIONS_BY_ACCOUNT: Readonly<
	Record<string, readonly MockYouTubeRawItem[]>
> = Object.freeze({
	'acct-alice-yt': [
		{
			videoId: 'yt_alice_01',
			title: 'Introduction to Formal State Machines',
			channel: 'Systems Lab',
			publishedAt: '2026-12-01T10:00:00.000Z'
		},
		{
			videoId: 'yt_alice_02',
			title: 'Deterministic Testing Without Real Clocks',
			channel: 'Testing Weekly'
		},
		{
			videoId: 'yt_alice_03',
			title: 'Accessible Keyboard Navigation Patterns',
			channel: 'Web Craft',
			publishedAt: '2026-12-10T15:30:00.000Z'
		}
	],
	'acct-bob-yt': [
		{
			videoId: 'yt_bob_01',
			title: 'Acoustic Guitar Fingerpicking Basics',
			channel: 'Music Studio',
			publishedAt: '2026-11-28T08:00:00.000Z'
		},
		{
			videoId: 'yt_bob_02',
			title: 'Sourdough Fermentation Temperature Guide',
			channel: 'Daily Bake'
		}
	]
});

export const MOCK_YOUTUBE_CAPTIONS_BY_VIDEO: Readonly<Record<string, readonly MockCaptionTrack[]>> =
	Object.freeze({
		yt_alice_01: [
			{ language: 'en', provenance: 'manual', text: 'Welcome to formal state machines.' },
			{ language: 'pt', provenance: 'automatic', text: 'Bem-vindo a maquinas de estado formais.' }
		],
		yt_alice_02: [
			{
				language: 'en',
				provenance: 'automatic',
				text: 'Never sleep in unit tests; inject a fake clock.'
			}
		],
		yt_alice_03: [],
		yt_bob_01: [
			{ language: 'en', provenance: 'manual', text: 'Start with a steady thumb pattern.' }
		]
	});

function nonEmptyString(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim() ? value : undefined;
}

export function normalizeYouTubeItem(raw: unknown): YouTubeRecommendation | undefined {
	if (!raw || typeof raw !== 'object') return undefined;
	const item = raw as Record<string, unknown>;
	const videoId = nonEmptyString(item.videoId);
	const title = nonEmptyString(item.title);
	const channel = nonEmptyString(item.channel);
	if (!videoId || !title || !channel) return undefined;
	return {
		videoId,
		title,
		channel,
		publishedAt: nonEmptyString(item.publishedAt) ?? 'not recorded',
		link: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
	};
}

export function selectMockCaptionTrack(
	tracks: readonly MockCaptionTrack[],
	preferredLanguage?: string
): MockCaptionTrack | undefined {
	if (tracks.length === 0) return undefined;
	if (!preferredLanguage) return tracks[0];
	const normalized = preferredLanguage.trim().toLowerCase();
	return tracks.find((track) => track.language.toLowerCase() === normalized);
}

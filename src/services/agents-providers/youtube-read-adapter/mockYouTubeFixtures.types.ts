// @harness-uid u_6dnhu6x5ls
import type { YouTubeCaptionProvenance } from '../../../core/agents-providers/mediaReadContracts.types';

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

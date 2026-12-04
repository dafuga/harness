// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { ReferencePicture } from './designReferenceArtboards.types';

/** A file that tells what the screen holds today: a screenshot, or source text. */
export interface ContentFile {
	path: string;
	sha256: string;
	picture?: ReferencePicture;
	text?: string;
}

/** An approved artboard read at its pinned revision, to be rendered as a style picture. */
export interface StyleArtboard {
	path: string;
	html: string;
	size: ArtboardSize;
}

/** What a styled drawing is made from: the look, and separately what the screen holds. */
export interface StyleSources {
	style: (ReferencePicture | StyleArtboard)[];
	content: ContentFile[];
	goal?: string;
	/** Every page with a saved approved design, by name. */
	pages: string[];
	/** The saved page named with --over as the one a dialog sits over. */
	over?: { page: string; boards: StyleArtboard[] };
}

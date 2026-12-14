export type PartPreviewManifestEntry = {
	scenario: string;
	state: string;
	viewport: string;
	sha256: string;
	receiptSha256: string;
	runId?: string;
	commit?: string;
	thumbUrl: string;
	fullUrl: string;
	galleryClips?: Partial<Record<'desktop' | 'tablet' | 'phone', string>>;
};

export type PartPreviewManifest = Record<string, PartPreviewManifestEntry>;

export type AcceptedBuildEntry = {
	pageKey: string;
	pageDir: string;
	runId: string;
	commit?: string;
};

export type ComponentClipTarget = {
	component: string;
	build: AcceptedBuildEntry;
	receiptSha256: string;
};

export type RenderedComponentClip = {
	pngBytes: Buffer;
	galleryClips?: Partial<Record<'desktop' | 'tablet' | 'phone', Buffer>>;
	visibleText?: string;
	receiptSha256: string;
	runId: string;
	commit?: string;
};

export type CollectPartPreviewsOptions = {
	root?: string;
	buildsDir?: string;
	deployMdPath?: string;
	outAssetsDir?: string;
	outManifestPath?: string;
	publicPrefix?: string;
	acceptedLists?: readonly string[];
	includeFactories?: boolean;
	contactSheetPath?: string;
};

export const HUB_LIGHT_BG = { r: 242, g: 239, b: 227, alpha: 1 }; // #f2efe3
export const THUMB_W = 480;
export const THUMB_H = 360; // 4:3
export const MIN_FILE_BYTES = 2048;
export const MAX_THUMB_BYTES = 40 * 1024;
export const MIN_NON_BG_RATIO = 0.02;

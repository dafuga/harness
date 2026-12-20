// @harness-uid u_imgcardtyp
export interface ImageCardItem {
	src: string;
	alt: string;
	label?: string;
	caption?: string;
}

export type ImageCardLayout = 'single' | 'grid' | 'list';

export interface ImageCardProps {
	images?: readonly ImageCardItem[];
	src?: string | null;
	alt?: string;
	title?: string;
	caption?: string;
	layout?: ImageCardLayout;
	unavailableMessage?: string;
	maxWidth?: string;
	open?: (image: ImageCardItem) => void;
	next?: (image: ImageCardItem) => void;
	previous?: (image: ImageCardItem) => void;
	/** Hides the per-card label lines; accessible names are unchanged. Defaults to shown. */
	showLabels?: boolean;
	/** Handles a tap by inspecting the card; return true to skip the zoom lightbox. */
	onInspect?: (image: ImageCardItem, trigger: HTMLElement) => boolean;
}

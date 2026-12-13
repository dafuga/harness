export type ExplorerDevice = 'desktop' | 'tablet' | 'phone';

export interface ExplorerGalleryState {
	id: string;
	title: string;
}

export interface ExplorerProofCapture {
	state: string;
	viewport: string;
	build: string;
	capturedAt: string;
	url: string;
}

export interface ExplorerGalleryInput {
	states: readonly ExplorerGalleryState[];
	captures: readonly ExplorerProofCapture[];
}

export type ExplorerGalleryItem =
	| {
			id: string;
			state: string;
			stateTitle: string;
			device: ExplorerDevice;
			missing: false;
			url: string;
			build: string;
			capturedAt: string;
			caption: string;
			note: string;
	  }
	| {
			id: string;
			state: string;
			stateTitle: string;
			device: ExplorerDevice;
			missing: true;
			url?: undefined;
			build?: undefined;
			capturedAt?: undefined;
			caption?: undefined;
			note: string;
	  };

export interface ExplorerGalleryStateGroup {
	state: string;
	stateTitle: string;
	items: ExplorerGalleryItem[];
}

/** Project catalog totals as the overview/proof API measured them. */
export interface ExplorerCatalogCounts {
	pages?: number;
	components?: number;
	factories?: number;
}

export interface ExplorerCaptureGalleryProps {
	/** The page or component the captures belong to. */
	title?: string;
	/** Catalog counts; only supplied totals render, never invented numbers. */
	counts?: ExplorerCatalogCounts;
	/** The state and device matrix built by buildExplorerGallery. */
	items: readonly ExplorerGalleryItem[];
	/** Currently open capture id in the lightbox, if any. */
	selectedId?: string | null;
}

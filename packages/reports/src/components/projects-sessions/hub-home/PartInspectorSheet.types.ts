import type { Snippet } from 'svelte';
import type { PreviewPartInfo } from './previewHeader.types';

export interface PartInspectorSheetProps {
	readonly part: PreviewPartInfo;
	readonly platformName?: string | null;
	readonly platformNote?: string | null;
	readonly platformBuiltPercent?: number | null;
	readonly commitBadge?: Snippet;
	readonly buildBadge?: Snippet;
	readonly testStatusBadge?: Snippet;
	readonly onClose?: () => void;
	readonly onOpenHistory?: (part: PreviewPartInfo) => void;
	readonly onGoToPage?: (part: PreviewPartInfo) => void;
}

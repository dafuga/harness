import type { Snippet } from 'svelte';
import type { PreviewPlatformOption, PreviewPlatformScreenSize } from './previewHeader.types';

export interface PreviewPageOption {
	readonly id: string;
	readonly label: string;
}

export interface PreviewTopBarProps {
	readonly title: string;
	readonly subtitle?: string | null;
	readonly projectName: string;
	readonly partName: 'AppPage' | 'PrototypePage';
	readonly backLabel?: string;
	readonly onBack?: () => void;
	readonly pages?: readonly PreviewPageOption[];
	readonly currentPageId?: string;
	readonly pageMenuLabel?: string;
	readonly pageSwitchDisabled?: boolean;
	readonly onSelectPage?: (pageId: string) => void;
	readonly showControls?: boolean;
	readonly platforms?: readonly PreviewPlatformOption[];
	readonly selectedPlatformId?: string | null;
	readonly screenSize?: PreviewPlatformScreenSize;
	readonly platformMenuOpen?: boolean;
	readonly labelsOn?: boolean;
	readonly onTogglePlatformMenu?: (next: boolean) => void;
	readonly onSelectPlatform?: (platformId: string | null) => void;
	readonly onSelectScreenSize?: (size: PreviewPlatformScreenSize) => void;
	readonly onToggleLabels?: (next: boolean) => void;
	readonly showCompare?: boolean;
	readonly comparing?: boolean;
	readonly onToggleCompare?: () => void;
	readonly showScreenSize?: boolean;
	readonly showComments?: boolean;
	readonly commentsOpen?: boolean;
	readonly commentCount?: number;
	readonly onToggleComments?: () => void;
	readonly extraActions?: Snippet;
}

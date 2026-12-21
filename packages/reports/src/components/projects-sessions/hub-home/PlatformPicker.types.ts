import type { PreviewPlatformOption, PreviewPlatformScreenSize } from './previewHeader.types';

export interface PlatformPickerProps {
	readonly projectName: string;
	readonly platforms: readonly PreviewPlatformOption[];
	readonly selectedPlatformId?: string | null;
	readonly screenSize?: PreviewPlatformScreenSize;
	readonly open?: boolean;
	readonly onToggleOpen?: (next: boolean) => void;
	readonly onSelectPlatform?: (platformId: string | null) => void;
	readonly onSelectScreenSize?: (size: PreviewPlatformScreenSize) => void;
}

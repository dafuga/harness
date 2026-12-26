import type { Snippet } from 'svelte';
import type {
	BuildBadgeData,
	BuildProgressData,
	CommitStateInfo,
	CommitSummary
} from './commitBuild.types';
import type { TestStatusData } from './testRun.types';

export interface PreviewPartTestSummary {
	readonly passed: number;
	readonly total: number;
	readonly sha?: string;
}

export interface PreviewPartInfo {
	readonly id: string;
	readonly name: string;
	readonly kind: string;
	readonly projectId: string;
	readonly projectName: string;
	readonly summary?: string;
	readonly side?: string;
	readonly commit?: CommitSummary | null;
	readonly commitState?: CommitStateInfo | null;
	readonly build?: BuildBadgeData | null;
	readonly platforms?: readonly { readonly id: string; readonly name: string }[];
	readonly factories?: readonly string[];
	readonly platformNote?: string | null;
	readonly platformBuiltPercent?: number | null;
	readonly tests?: PreviewPartTestSummary | null;
	readonly openCommentCount?: number;
	readonly commentPreviews?: readonly string[];
}

export type PreviewPlatformScreenSize = 'auto' | 'phone' | 'tablet' | 'desktop';
export type PlatformFrameKind = 'none' | 'phone' | 'macos' | 'web' | 'console';

export interface PreviewPlatformOption {
	readonly id: string;
	readonly name: string;
	readonly status: string;
	readonly version?: string | null;
	readonly build?: string | null;
	readonly hasUi: boolean;
	readonly builtPercent?: number | null;
	readonly disabled?: boolean;
}

export interface PreviewPlatformPlacement {
	readonly id: string;
	readonly name?: string;
	readonly description?: string;
	readonly kind?: string;
	readonly runsOn: readonly string[];
	readonly unavailableReason?: string | null;
	readonly buildState?: 'none' | 'building' | 'built' | 'adapter';
}

export interface PartTappedMessage {
	readonly type: 'harness:part-tapped';
	readonly v: 1;
	readonly part: string;
	readonly project: string;
	readonly from: 'app' | 'prototype';
	readonly env?: string;
	readonly screen: PreviewPlatformScreenSize;
	readonly platform?: string;
	readonly side: 'left' | 'right';
}

export interface OverlayLabelItem {
	readonly id: string;
	readonly name: string;
	readonly factory?: string;
	readonly count: number;
	readonly isPage?: boolean;
	readonly unavailable?: boolean;
	readonly x: number;
	readonly y: number;
}

export interface MissingPlatformNote {
	readonly partId: string;
	readonly platformId: string;
	readonly text: string;
	readonly x: number;
	readonly y: number;
}

export interface PreviewPlatformConsoleData {
	readonly command?: string;
	readonly running: readonly PreviewPlatformPlacement[];
	readonly endpoints: readonly string[];
	readonly notHere: readonly PreviewPlatformPlacement[];
}

export interface PreviewHeaderSlots {
	readonly commitLine?: Snippet;
	readonly buildLine?: Snippet;
}

export interface PreviewHeaderProps extends PreviewHeaderSlots {
	readonly platforms?: readonly PreviewPlatformOption[];
	readonly selectedPlatformId?: string | null;
	readonly partPlacements?: readonly PreviewPlatformPlacement[];
	readonly inspectedPart?: PreviewPartInfo | null;
	readonly commit?: CommitSummary | null;
	readonly commitState?: CommitStateInfo | null;
	readonly build?: BuildBadgeData | null;
	readonly buildProgress?: BuildProgressData | null;
	readonly test?: TestStatusData | null;
	readonly pageName?: string;
	readonly pageFactory?: string;
	readonly urlHost?: string;
	readonly endpoints?: readonly string[];
	readonly onPlatformChange?: (platformId: string | null) => void;
	readonly onPartTap?: (message: PartTappedMessage) => void;
	readonly onCloseInspector?: () => void;
	readonly onOpenPartHistory?: (part: PreviewPartInfo) => void;
	readonly onGoToPartPage?: (part: PreviewPartInfo) => void;
	readonly onComparePage?: () => void;
}

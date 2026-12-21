import type { Snippet } from 'svelte';
import type { CompareKey, ComparePickerOptions, VersionPickerTab } from './VersionPicker.types';

/** Mirrors CompareFactory.types.ts so CompareProjection passes directly with zero casts. */
export type CompareTargetKind = 'environment' | 'build' | 'prototype';

export type CompareScreenSize = 'auto' | 'phone' | 'tablet' | 'desktop';

export interface CompareSide {
	readonly key: CompareKey;
	readonly kind: CompareTargetKind;
	readonly label: string;
	readonly version: string;
	readonly available: boolean;
	readonly unavailableReason: string | null;
	readonly fallbackKey: CompareKey | null;
	readonly fallbackLabel: string | null;
	readonly isFresh: boolean;
}

export interface ComparePageRef {
	readonly name: string;
	readonly index: number;
	readonly id?: string;
	readonly path?: string;
	readonly isTimeline?: boolean;
}

export type CompareProgressState = 'done' | 'now' | 'pending';

export interface CompareProgressStep {
	readonly label: string;
	readonly state: CompareProgressState;
	readonly spinning: boolean;
}

export interface CompareCommentProgress {
	readonly steps: readonly [
		CompareProgressStep,
		CompareProgressStep,
		CompareProgressStep,
		CompareProgressStep
	];
	readonly currentStep: 0 | 1 | 2 | 3 | 4;
	readonly waitingForOk: boolean;
	readonly readyVersion: string | null;
	readonly compareBeforeKey: CompareKey | null;
}

export interface CompareProjection {
	readonly projectId: string;
	readonly left: CompareSide;
	readonly right: CompareSide;
	readonly sameVersion: boolean;
	readonly sync: boolean;
	readonly leftPageIndex: number;
	readonly missingPageTitle: string | null;
	readonly availableLeftPages: readonly ComparePageRef[];
	readonly leftDeviceOverride: string | null;
	readonly timelineSingleSideOnly: boolean;
	readonly picker: ComparePickerOptions;
	readonly commentProgress: CompareCommentProgress | null;
}

export interface ComparePartSelection {
	readonly side: 'left' | 'right';
	readonly path: readonly number[];
	readonly sameVersion: boolean;
	readonly x?: number;
	readonly y?: number;
}

export interface ScrollTarget {
	scrollTop: number;
	scrollLeft: number;
}

export interface ScrollSyncState {
	muted: ScrollTarget | null;
	until: number;
}

import type { PartTappedMessage, PreviewPlatformOption } from './previewHeader.types';

export interface CompareViewProps {
	readonly projection: CompareProjection;
	readonly projectName?: string;
	readonly isApp?: boolean;
	readonly commentMode?: boolean;
	readonly labelsOn?: boolean;
	readonly platform?: PreviewPlatformOption | null;
	readonly rightPageTitle?: string;
	readonly leftScreenSize?: CompareScreenSize;
	readonly pickerOpen?: boolean;
	readonly pickerTab?: VersionPickerTab;
	readonly leftMenuOpen?: boolean;
	readonly sheetOpen?: boolean;
	readonly onTogglePicker?: () => void;
	readonly onClosePicker?: () => void;
	readonly onPickerTabChange?: (tab: VersionPickerTab) => void;
	readonly onToggleLeftMenu?: () => void;
	readonly onCloseLeftMenu?: () => void;
	readonly onSyncChange?: (sync: boolean) => void;
	readonly onPickLeftKey?: (key: CompareKey) => void;
	readonly onPickLeftPage?: (index: number) => void;
	readonly onPickLeftScreenSize?: (size: CompareScreenSize) => void;
	readonly onComment?: () => void;
	readonly onCompareBefore?: (key: CompareKey) => void;
	readonly onPartSelect?: (selection: ComparePartSelection) => void;
	readonly onPartTap?: (message: PartTappedMessage) => void;
	readonly leftPreview?: Snippet;
	readonly rightPreview?: Snippet;
	readonly pins?: Snippet;
	readonly sideSheet?: Snippet;
}

export interface VisualReview {
	build?: { previous: string | null; design: string; match: number };
	key: string;
	id: string;
	version: string;
	reference: string;
	actual: string;
	diff: string;
}

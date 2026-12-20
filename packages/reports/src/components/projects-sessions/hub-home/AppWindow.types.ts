import type { Component } from 'svelte';
import type { AppEnvironmentItem, AppUrlRejectionReason } from './BrowserBar.types';

export type AppScreenSize = 'desktop' | 'tablet' | 'phone';

export type AppWindowFailureReason = AppUrlRejectionReason | 'load-error';

export interface AppInspectablePart {
	readonly id: string;
	readonly label: string;
}

export interface AppPartSelection {
	readonly part: string;
	readonly label?: string;
	readonly page?: string;
	readonly environmentId: string;
	readonly version: string;
}

export interface VerifiedFrameEvent {
	readonly kind: 'page-changed' | 'part-selected' | 'scrolled';
	readonly scroll?: number;
	readonly page?: string;
	readonly part?: string;
	readonly label?: string;
}

export interface HostedPreview {
	readonly projectId: string;
	readonly version: string;
	readonly origin: string;
	readonly component: Component;
}
export type PreviewMotion = { page: string } | { scroll: number };
export interface PreviewLink {
	readonly motion?: PreviewMotion;
	report(value: PreviewMotion): void;
}
export interface AppWindowProps {
	readonly motion?: PreviewMotion;
	readonly onMotion?: (value: PreviewMotion) => void;
	readonly projectId?: string;
	readonly environment?: AppEnvironmentItem | null;
	readonly address?: string | null;
	readonly allowedHosts?: readonly string[];
	readonly screenSize?: AppScreenSize;
	readonly commentMode?: boolean;
	readonly openInSecureBrowser?: boolean;
	readonly loading?: boolean;
	readonly error?: string | null;
	readonly currentPage?: string;
	readonly parts?: readonly AppInspectablePart[];
	readonly onPageChange?: (page: string) => void;
	readonly onPartSelect?: (selection: AppPartSelection) => void;
	readonly onCouldNotOpen?: (reason: AppWindowFailureReason, message: string) => void;
	readonly onStartEnvironment?: (environmentId: string) => void;
	readonly onOpenSecureBrowser?: (environmentId: string) => void;
	readonly onRetry?: () => void;
}

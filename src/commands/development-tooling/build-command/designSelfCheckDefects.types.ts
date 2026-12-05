// @harness-uid u_kw7hf3onif
import type { DesignProblem } from './designSelfCheck.types';

/** Left-edge vertical navigation container measured in the browser. */
export interface SidebarBox {
	top: number;
	bottom: number;
	height: number;
}

/** One list card with its declared total, rendered row titles, and "Show N more" count. */
export interface CardSnapshot {
	title: string;
	declaredTotal?: number;
	rows: string[];
	moreCount?: number;
}

/** One status/attention pill chip outside list cards and navigation. */
export interface StatusChipSnapshot {
	text: string;
	inTopBar: boolean;
}

/** One compact top-bar status icon with an optional numeric count badge. */
export interface IconBadgeSnapshot {
	count?: number;
	label: string;
}

/** Measured layout, notes, lists, and status indicators of one rendered artboard. */
export interface BoardSnapshot {
	artboard: string;
	width: number;
	height: number;
	heading?: string;
	actions: string[];
	notes: string[];
	sidebar?: SidebarBox;
	cards: CardSnapshot[];
	statusChips: StatusChipSnapshot[];
	topIconBadges: IconBadgeSnapshot[];
}

export type DefectCheck = (snapshots: BoardSnapshot[]) => DesignProblem[];

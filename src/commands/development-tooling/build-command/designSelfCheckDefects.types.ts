// @harness-uid u_kw7hf3onif
import type { DesignProblem } from './designSelfCheck.types';

export interface SidebarBox {
	top: number;
	bottom: number;
	height: number;
}

export interface CardSnapshot {
	title: string;
	declaredTotal?: number;
	rows: string[];
	moreCount?: number;
}

export interface StatusChipSnapshot {
	text: string;
	inTopBar: boolean;
}

export interface IconBadgeSnapshot {
	count?: number;
	label: string;
}

export interface SearchBoxSnapshot {
	inCard: boolean;
	top: number;
}

export interface StatusBlockSnapshot {
	text: string;
	top: number;
	bottom: number;
}

export interface ListGeometrySnapshot {
	itemCount: number;
	columns: number;
	avgWidth: number;
	avgHeight: number;
	hasActionButtons: boolean;
}

export interface TileGapSnapshot {
	tileWidth: number;
	tileHeight: number;
	emptyGap: number;
}

export interface NarrowTileSnapshot {
	tileWidth: number;
	tileHeight: number;
	containerWidth: number;
	columns: number;
}

export interface FlatTileSnapshot {
	tileWidth: number;
	tileHeight: number;
	ratio: number;
	columns: number;
}

export type BrandLogoStatus = 'shared' | 'custom' | 'empty' | 'missing';

export interface RawBrandLogo {
	brand?: string;
	hasSvg: boolean;
	hasMarkAttr: boolean;
	hasCustomShapes: boolean;
	rectCount: number;
	firstRectWidth: number;
	hasImg: boolean;
	hasCssMark: boolean;
	hasPseudoGlyph?: boolean;
}

export interface TopHeaderBox {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface BoardSnapshot {
	artboard: string;
	width: number;
	height: number;
	notes: string[];
	sidebar?: SidebarBox;
	topHeader?: TopHeaderBox;
	hasSharedShell?: boolean;
	cards: CardSnapshot[];
	heading?: string;
	actions: string[];
	statusChips: StatusChipSnapshot[];
	topIconBadges: IconBadgeSnapshot[];
	brand?: string;
	brandLogo?: BrandLogoStatus;
	navItems: string[];
	activeNavItems: string[];
	topNavItems: string[];
	tabItems: string[];
	activeTabItems: string[];
	searchBoxes: SearchBoxSnapshot[];
	statusBlocks: StatusBlockSnapshot[];
	lists: ListGeometrySnapshot[];
	tileGaps?: TileGapSnapshot[];
	narrowTiles?: NarrowTileSnapshot[];
	flatTiles?: FlatTileSnapshot[];
	bodyFontPx?: number;
	contentWidthRatio?: number;
	visibleFields?: string[];
	bodyText: string;
	fontFamily?: string;
	listItemLabels?: string[];
	isOverlay?: boolean;
	codeInputs?: string[];
}

export type DefectCheck = (snapshots: BoardSnapshot[]) => DesignProblem[];

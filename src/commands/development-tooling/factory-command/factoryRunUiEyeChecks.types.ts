export type EyeBox = {
	top: number;
	left: number;
	right: number;
	bottom: number;
	width: number;
	height: number;
};

export type GluedEntry = { el: string; text: string };
export type BoxEdge = { top: number; bottom: number; left: number; right: number; height: number };
export type FlexItemSample = {
	el: string;
	text: string;
	boxH: number;
	contentH: number;
	flexBasis: string;
	flexGrow: number;
	minHeightPx: number;
	hasJustifyOrAspect: boolean;
	isScrollable: boolean;
	isLeafText: boolean;
};

export type CroppedImageRecord = {
	selector: string;
	src: string;
	hiddenPct: number;
	reason: string;
	naturalWidth: number;
	naturalHeight: number;
	boxWidth: number;
	boxHeight: number;
};

export type HiddenScrollAreaRecord = {
	el: string;
	hiddenCount: number;
	totalCount: number;
	scrollH: number;
	clientH: number;
	sampleText?: string;
};

export type VerticallyClippedBlockRecord = {
	el: string;
	text: string;
	scrollH: number;
	clientH: number;
};

export type FixedOverlayCoverRecord = {
	overlay: string;
	control: string;
	overlapPx: number;
	viewportWidth: number;
};

export type TopbarControlOverlapRecord = {
	a: string;
	b: string;
	overlapPx: number;
	viewportWidth: number;
};

export type UndersizedPhoneButtonRecord = {
	el: string;
	label: string;
	width: number;
	height: number;
	isIcon: boolean;
};

export type RenderedDomSnapshot = {
	isShell: boolean;
	viewport: { width: number; height: number };
	rootText: string;
	rootRect: EyeBox;
	firstContentTop: number | null;
	h1s: Array<{ text: string; visible: boolean }>;
	headings: Array<{ tag: string; text: string; visible: boolean }>;
	cards: Array<{ titleText: string; bodyText: string; outsideControls: string[] }>;
	looseIconsOrButtons: number;
	clippedTexts: Array<{ text: string; scrollW: number; clientW: number }>;
	countLabels: Array<{ text: string; count: number }>;
	emptyOptionalElements?: string[];
	visibleItemCount: number;
	sectionTexts: string[];
	visibleNavItems?: string[];
	visibleButtons?: string[];
	activeNavItems?: string[];
	h1Rect?: EyeBox | null;
	headingRowLeft?: number | null;
	firstContentRect?: EyeBox | null;
	titleToContentGap?: number | null;
	h1OverlapElement?: string | null;
	emptyStateBodyText?: string;
	firstVisibleTopGap?: number | null;
	maxPreH1Gap?: number;
	overlappingTexts?: Array<{ a: string; b: string }>;
	rootBoxStyle?: { paddingTop: number; marginTop: number; verticallyCentered: boolean };
	lowContrastControls?: Array<{ tag: string; text: string; ratio: number; fg: string; bg: string }>;
	narrowWrappedTexts?: Array<{ el: string; text: string; width: number; lines: number; fontSize: number }>;
	invalidHrefs?: Array<{ text: string; href: string }>;
	bodyFontFamily?: string;
	unresolvedHxTokens?: string[];
	brokenImages?: Array<{ selector?: string; src: string; alt: string; reason?: string }>;
	croppedImages?: CroppedImageRecord[];
	hiddenScrollAreas?: HiddenScrollAreaRecord[];
	verticallyClippedBlocks?: VerticallyClippedBlockRecord[];
	fixedOverlayCovers?: FixedOverlayCoverRecord[];
	topbarControlOverlaps?: TopbarControlOverlapRecord[];
	undersizedPhoneButtons?: UndersizedPhoneButtonRecord[];
	roundedBoxOverflows?: Array<{ el: string; text: string; textW: number; boxW: number }>;
	asymmetricMargins?: Array<{ el: string; leftMargin: number; rightMargin: number }>;
	gluedTexts?: Array<{ el: string; text: string }>;
	leakedLiterals?: Array<{ el: string; token: string; text: string }>;
	commaGluedTexts?: Array<{ el: string; text: string }>;
	spaceBeforePunctTexts?: Array<{ el: string; text: string }>;
	leadingSeparatorLines?: Array<{ el: string; text: string }>;
	asymmetricSepTexts?: Array<{ el: string; text: string }>;
	flexColumnBlankSpaces?: Array<{ el: string; text: string; boxH: number; contentH: number; flexBasis: string }>;
	phoneDialogOffscreenInputs?: Array<{ el: string; label: string; bottom: number; visibleBottom: number }>;
	punctuationOnlyWrapLines?: Array<{ el: string; text: string }>;
	brokenTableIdentifiers?: Array<{ el: string; ident: string; spareColPx: number }>;
	stretchedPhoneLabels?: Array<{ el: string; text: string; boxH: number; contentH: number }>;
	rowCenterMisalignments?: Array<{ row: string; a: string; b: string; diffPx: number }>;
	unevenListRowPaddings?: Array<{ row: string; topSpace: number; bottomSpace: number; diffPx: number }>;
	busyIndicators?: Array<{ el: string; text: string }>;
	hasSuccessNotice?: boolean;
	tightFormSiblingGaps?: Array<{ prev: string; next: string; gap: number }>;
	emptyTableColumns?: Array<{ header: string; rows: number }>;
	emptyTableCells?: Array<{ header: string; row: number }>;
	duplicateStatusWords?: Array<{ el: string; text: string }>;
	statusLabelLeaves?: Array<{ el: string; text: string }>;
	placeholderTextLeaves?: Array<{ el: string; text: string }>;
	visibleIconControls?: Array<{ el: string; label: string; width: number; height: number }>;
	calendarWeek?: {
		trackLeft: number;
		trackWidth: number;
		bodyTop: number;
		bodyHeight: number;
		blocks: Array<{
			timeText: string;
			left: number;
			top: number;
			width: number;
			height: number;
			expectedTopPct: number | null;
		}>;
	} | null;
};

export type SiblingRowInfo = {
	tag: string;
	cls: string;
	width: number;
	height: number;
	hasDividerBorder: boolean;
	hasOwnRoundedFrame: boolean;
	isAlertOrNotice: boolean;
};

export type EyeReviewExpectation = {
	expectedSections: string[];
	expectedNavItems?: string[];
	expectedButtons?: string[];
	requireActiveNav?: boolean;
	requireFlushRoot?: boolean;
	omitted?: readonly string[];
	componentKind?: 'page' | 'heading' | 'card' | 'shell';
	expectedTitle?: string;
	state?: string;
	fixtureProps?: Record<string, unknown>;
};

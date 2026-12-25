// @harness-uid u_un4x7pyzag
export interface BuildDesignMatchRound {
	readonly round: number;
	readonly matchPercent: number;
	readonly elapsedMs: number;
	readonly targetPercent: number;
	readonly targetMet: boolean;
	readonly model?: string | null;
	readonly summary?: string | null;
}

export interface BuildDesignMatchPart {
	readonly id: string;
	readonly label: string;
	readonly matchPercent: number;
	/** Differences nobody has approved or rejected yet. */
	readonly differences: number;
}

export interface BuildDesignMatchData {
	readonly model?: string | null;
	readonly targetPercent: number;
	readonly maxRounds: number;
	readonly status: 'matched' | 'max-rounds-reached' | 'error';
	readonly finalMatchPercent: number;
	readonly totalElapsedMs: number;
	readonly recordedAt?: string | null;
	readonly needsReview?: boolean;
	readonly reviewSummary?: string | null;
	readonly manualLandCommand?: string | null;
	readonly rounds: readonly BuildDesignMatchRound[];
	/** Match per part, shown when the build needs review. */
	readonly parts?: readonly BuildDesignMatchPart[];
	readonly branch?: string | null;
	/** Shown in place of the branch when the build came from a plan. */
	readonly planTitle?: string | null;
	readonly prNumber?: number | null;
}

export interface DesignMatchDifference {
	readonly id: string;
	readonly what: string;
	readonly part: string;
	/** Share of the part's pixels that differ. */
	readonly areaPercent: number;
	/** Left, top, width and height of the mark, as percentages of the picture. */
	readonly box: readonly [number, number, number, number];
	readonly state: 'open' | 'approved' | 'rejected';
	/** Who approved it, when and until when; shown on approved differences. */
	readonly approval?: string | null;
}

export interface DesignMatchViewData {
	readonly commit: string;
	/** Share of pixels that match before any approval. */
	readonly pixelPercent: number;
	/** Match counting approved differences. */
	readonly matchPercent: number;
	readonly prototypeImage?: string | null;
	readonly appImage?: string | null;
	readonly differences: readonly DesignMatchDifference[];
	/** A page's parts, layout first; omitted for a single component. */
	readonly parts?: readonly (Omit<BuildDesignMatchPart, 'matchPercent'> & {
		/** The page's shared layout, the only row with a Matches or Check tag. */
		readonly layout?: boolean;
	})[];
}

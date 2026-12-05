export type TrackerCalls = string[][];
export type FixtureVariant = 'rejected-round1' | 'rejected-round2' | 'approved';
export type LayoutMutator = (layout: 'desktop' | 'tablet' | 'phone', html: string) => string;

export interface FixtureDrawSpec {
	page: string;
	subdir: string;
	withReferences: boolean;
	mutate?: LayoutMutator;
}

/** The parts of a drawing receipt the tests read. */
export interface DrawRun {
	mode: string;
	status: string;
	mock?: string;
	costUsd: number;
	budgetUsd: number;
	canvas: string;
	fixRounds: number;
	reason?: string;
	references: { path: string }[];
	artboards: { name: string; size: string; path: string }[];
	pictures: string[];
	attempts: { stage: string; model: string; effort: string }[];
	checks: { problems: { artboard: string; problem: string }[] }[];
	review?: { item: string; question: string; design: string; artifact: unknown };
	failure?: { item: string; title: string };
	tracker: TrackerCalls;
}

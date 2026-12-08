// @harness-uid u_kw7hf3onif
import type { BuildPartKind, PublishedPlan, TaskBuild } from './buildTask.types';

/** One picture on the sheet: its bytes as a data address and its real pixel size. */
export interface SheetPicture {
	src: string;
	width: number;
	height: number;
}

/** A part as the plan names it: the stem its crop and its tester files share. */
export interface SheetPartName {
	name: string;
	kind: BuildPartKind;
	stem: string;
	/** The crop's file in the plan run folder; a part the plan shows no crop of has none. */
	image?: string | null;
	/** The model that wrote each round of the part, in order; a part no coder wrote has none. */
	coders?: string;
	/** When every worker round of the part failed: how many, how each ended and which was judged. */
	failed?: string;
	/** The judged round whose failed verdict this build kept for a later round, by its number. */
	kept?: number;
}

/** What a part's receipt rows tell the sheet of its rounds. */
export type SheetRounds = Pick<SheetPartName, 'coders' | 'failed' | 'kept'>;

/** What the sheet reads of one tester verdict file, whatever else the file holds. */
export interface SheetVerdict {
	/** Absent when the file gives neither pass nor fail. */
	verdict?: 'pass' | 'fail';
	kind?: string;
	/** Picture failures, look failures, each "look not judged" note, then the rest: all failures. */
	lines: string[];
	/** True when a note says the part's look was not judged. */
	unjudged: boolean;
	screenshots: string[];
	/** The picture proof's own picture: the built part alone, with the room its crop shows. */
	built?: string;
	/** The flagged sections, when the built picture shown is the one they were measured on. */
	flags?: SheetFlag[];
}

/** One band of the sheet: a part's design crop beside its built picture. */
/** A section of the built picture that clearly differs from the design, in that picture's pixels. */
export interface SheetFlag {
	name: string;
	score: number;
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface SheetBand {
	name: string;
	kind: string;
	/** The tester's verdict; without one, fail when every worker round failed, else absent. */
	verdict?: 'pass' | 'fail';
	unjudged: boolean;
	lines: string[];
	design?: SheetPicture;
	built?: SheetPicture;
	/** The sections of the built picture the section-level look flagged; outlined on the sheet. */
	flags?: SheetFlag[];
	/** The model that wrote each round of the part, in order. */
	coders?: string;
	/** The judged round the lines and the built picture are of, when later rounds left no verdict. */
	kept?: number;
}

/** Where a sheet is read from: the plan run folder, the tester's output folder and the parts. */
export interface SheetSource {
	plan: string;
	tested: string;
	parts: SheetPartName[];
}

export interface SheetRequest extends SheetSource {
	title: string;
	/** The PNG to write. */
	out: string;
	/** The project whose Playwright Chromium draws the sheet; this CLI's own when it has none. */
	root: string;
	/** Library folder Chromium needs on a host without its system libraries. */
	libs?: string;
}

/** The receipt's record of a build's sheet: the PNG, or why none was written. */
export interface BuildSheetRecord {
	path?: string;
	reason?: string;
}

/** What a task build keeps of its sheet in the receipt. */
export interface SheetedBuild {
	/** The design | built sheet of the last run: its PNG, or why none was written. */
	sheet?: BuildSheetRecord;
}

/** The effect that draws it; a build whose ports have none writes no sheet. */
export interface SheetPort {
	/** Write the design | built sheet of the build's parts; returns the PNG's path. */
	sheet?(build: TaskBuild, plan: PublishedPlan): Promise<string>;
}

// @harness-uid u_sbz3zzk4fx
import type { IosProjectText } from './checkIosProject.types';

export type IosRunner = {
	id: string;
	script: string;
	/** Matches the paths, relative to packages/desktop/ios, that the script compiles. */
	compiles: RegExp;
};

export type IosCandidate = {
	changed: string[];
	tree: string[];
	project: IosProjectText;
};

// @harness-uid u_kw7hf3onif
import type { SheetPartName, SheetPicture } from './buildSheet.types';
import type { SizeName, ThemeName } from './designSizes';
import type { RowFailure } from './part-tester/partTester.types';

export type PictureReader = (file: string) => Promise<SheetPicture | undefined>;
export type ViewKey = `${ThemeName}:${SizeName}`;
export type RecordedView = { size?: SizeName; theme?: ThemeName; image?: string };

export type RunSizes = {
	sizes?: { views?: RecordedView[] };
	result?: { sizes?: { views?: RecordedView[] } };
};

export interface BandContext {
	design: { plan: string; part: SheetPartName; views: Map<ViewKey, string> };
	built: { tested: string; stem: string; candidates: string[] };
	failures: RowFailure[];
	lightUnjudged: string[];
	darkUnjudged: string[];
}

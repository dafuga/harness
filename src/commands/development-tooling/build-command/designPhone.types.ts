// @harness-uid u_kw7hf3onif
import type { DesignBox } from './buildPartRows.types';
import type { PlanPart } from './buildTask.types';
import type { DesignSight } from './part-tester/designSight.types';
import type { PictureFacts } from './part-tester/partPicture.types';

/** What the approved phone artboard shows at the size it declares, or why none was read. */
export type PhoneDesign =
	| {
			width: number;
			height: number;
			sight: DesignSight;
			ground?: PictureFacts;
			headerBox?: DesignBox;
	  }
	| { reason: string };

/** The plan's pages, each judged on a whole artboard, and its sections, each on its share. */
export interface PageSections {
	pages: string[];
	sections: PlanPart[];
}

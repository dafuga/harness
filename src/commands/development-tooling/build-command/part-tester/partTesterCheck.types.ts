// @harness-uid u_kw7hf3onif
import type { EyeFlags } from './partEyeReview.types';
import type { CheckFlags } from './partTester.types';

/** The flags of a check that names its part, file and rows. */
export type Asked = CheckFlags &
	EyeFlags & { reused?: string } & Record<'part' | 'target' | 'rows', string>;

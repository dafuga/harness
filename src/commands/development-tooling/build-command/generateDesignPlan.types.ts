// @harness-uid u_kw7hf3onif
import type { readPageDesign } from './pageDesignManifest';

export type Design = Awaited<ReturnType<typeof readPageDesign>>;

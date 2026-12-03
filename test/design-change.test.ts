import { test } from 'vitest';
import { withTempRepo } from './support/temporary';
import { changeCases } from './support/design-change-cases';

// Split from design-references.test.ts: one asked change drawn on an approved design.
for (const [title, run, limit] of changeCases) test(title, () => withTempRepo(run), limit);

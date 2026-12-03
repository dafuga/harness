import { test } from 'vitest';
import { dialogOver, pagesBehind } from './support/design-dialog-checks';

// Split from design-references.test.ts: a dialog is drawn over the page it opens on.
test.each(pagesBehind)('harness design page draws a dialog over %s', dialogOver, 180000);

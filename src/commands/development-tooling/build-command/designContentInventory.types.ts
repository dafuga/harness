// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { contentInventory } from './designContentInventory';

/** What a screen holds, without its look: its purpose and everything a person reads or uses. */
export type ContentInventory = z.output<typeof contentInventory>;

/** One thing the screen holds, with its exact text. */
export type ContentItem = ContentInventory['items'][number];

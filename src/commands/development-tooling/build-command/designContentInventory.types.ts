// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { contentInventory } from './designContentInventory';
import type { TokenBlock } from './designArtboardTokens.types';
import type { ReferenceLayout } from './designReferenceArtboards.types';

/** What a screen holds, without its look: its purpose and everything a person reads or uses. */
export type ContentInventory = z.output<typeof contentInventory>;

/** One thing the screen holds, with its exact text. */
export type ContentItem = ContentInventory['items'][number];

/** What one layout of a styled drawing is asked for. */
export interface StyleRequest {
	layout: ReferenceLayout;
	/** The artboard's width in pixels; the model declares its height. */
	width: number;
	inventory: ContentInventory;
	/** The style pictures' largest flat colours, each as 'rgb(r,g,b) n%'. */
	fills: string[];
	/** The tokens the tool writes into the artboard; without them the model defines its own. */
	tokens?: TokenBlock;
}

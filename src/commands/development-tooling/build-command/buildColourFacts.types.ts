// @harness-uid u_kw7hf3onif
import type { ColourUse } from './part-tester/partStyle.types';

/** Colour values by the name that holds them: a theme's, or a design's. */
export type Colours = Record<string, string>;

/** One colour a style draws: its use, its value, and for a see-through ring its share in percent. */
export type Drawn = [use: ColourUse, colour: string, share?: number];

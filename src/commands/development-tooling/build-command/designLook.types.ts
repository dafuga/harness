// @harness-uid u_kw7hf3onif
import type { LookRead } from './buildLookGate.types';
import type { MovedElement } from './buildPartRows.types';
import type { ElementLook } from './part-tester/partLook.types';
import type { FieldRead, StyleFacts } from './part-tester/partStyle.types';

/** How the approved artboard draws each plan element, by element id. */
export type ElementLooks = Map<string, ElementLook>;

/** The plan elements the artboard draws elsewhere now, by element id, in plan order. */
export type MovedElements = ReadonlyMap<string, MovedElement>;

/**
 * The look of every plan element with the elements the artboard draws elsewhere now and the
 * colour tokens the artboard itself declares, or why the
 * approved artboard could not be read at all.
 */
export type DesignLooks =
	| { looks: ElementLooks; moved: MovedElement[]; tokens?: Record<string, string>; read?: LookRead }
	| { reason: string };

/** The in-page functions that read an approved artboard: every element's look, and its style. */
export interface DesignReader {
	designLooks(): ElementLook[];
	designStyles(): (StyleFacts | null)[];
	designFields(): (FieldRead | null)[];
	themeTokens(): Record<string, string>;
}

/** The render a plan measured its elements in: the exact markup, at the exact size. */
export interface SavedRender {
	html: string;
	/** The blob of the design artboard the plan rendered. */
	blob: string;
	/** How the plan numbered and measured its elements, when its record says. */
	scheme?: string;
	/** The computer the plan measured on, when its record says. */
	host?: string;
	viewport: { width: number; height: number };
}

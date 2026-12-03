// @harness-uid u_kw7hf3onif
import type { ElementLook } from './part-tester/partLook.types';

/** How the approved artboard draws each plan element, by element id. */
export type ElementLooks = Map<string, ElementLook>;

/** The look of every plan element, or why the approved artboard could not give it. */
export type DesignLooks = { looks: ElementLooks } | { reason: string };

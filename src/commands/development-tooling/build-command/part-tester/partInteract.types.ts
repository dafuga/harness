// @harness-uid u_kw7hf3onif
import type { svelte as sveltePlugin } from '@sveltejs/vite-plugin-svelte';
import type { build as viteBuild } from 'vite';
import type { Edges, WantedRow } from './partVisibility.types';

/**
 * What one control did when a person hovered, focused and clicked it in the mounted part. A
 * step the control could not take, such as focusing a disabled one, is left out.
 */
export interface ControlTrial {
	/** The place of the control's row among the part's rows. */
	index: number;
	role: string;
	name: string;
	/** Disabled by the `disabled` attribute or `aria-disabled`, before it was clicked. */
	disabled: boolean;
	/** It carries a state a click is to change: checked, pressed, selected or expanded. */
	stateful: boolean;
	/**
	 * The states of the other controls of its group that hold the same kind of state: one option
	 * of a one-of-many control is true and the rest are false. Left out when it holds no such state.
	 */
	peers?: string[];
	hover?: { from: Edges; to: Edges; hidden: boolean };
	/** `changed`: its picture differs when the keyboard focus is on it. */
	focus?: { changed: boolean };
	/** Its state before and after a click, and whether its picture changed. */
	click?: { before: string | null; after: string | null; changed: boolean };
}

/** The controls a part's rows name that a person can click, in the page the part is mounted in. */
export interface InteractInput {
	html: string;
	viewport: { width: number; height: number };
	/** The script that mounts the part: `partClient.mount(target, props)`. */
	client: string;
	props: Record<string, unknown>;
	rows: WantedRow[];
}

/** How one marked control stands in the page: its state, its place and whether it is drawn. */
export interface ControlReading {
	state: string | null;
	disabled: boolean;
	/** Its box in the viewport, and in the document, where a clip of the page is cut. */
	edges: Edges;
	doc: Edges;
	hidden: boolean;
}

/** A control a row names that a person can click, before any of its trials. */
export type MarkedControl = Pick<
	ControlTrial,
	'index' | 'role' | 'name' | 'disabled' | 'stateful' | 'peers'
>;

/** What the interaction render saw: a trial for each control, and why it could not run. */
export interface InteractSight {
	trials: ControlTrial[];
	skipped?: string;
}

/** The tools the client bundle is built with, loaded once by the renderer. */
export interface ClientTools {
	build: typeof viteBuild;
	svelte: typeof sveltePlugin;
}

/** What is wrong with one control, said as what a person expects and what they see. */
export type Said = { expected: string; seen: string };

/** The functions the interaction script defines in a page, by name. */
export type InPageFunctions = Record<string, (...asked: unknown[]) => unknown>;

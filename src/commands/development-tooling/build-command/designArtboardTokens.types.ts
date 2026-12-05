// @harness-uid u_kw7hf3onif

/**
 * The design tokens every layout of one drawing shares: each custom property defined on :root
 * with its light value, and the values that replace them under :root[data-theme="dark"].
 */
export interface TokenBlock {
	light: Record<string, string>;
	dark: Record<string, string>;
}

/** One CSS declaration of an artboard with the rule or attribute that holds it. */
export interface Declared {
	/** The selector of its rule, or which attribute holds it. */
	where: string;
	name: string;
	value: string;
}

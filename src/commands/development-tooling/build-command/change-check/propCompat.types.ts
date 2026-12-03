// @harness-uid u_kw7hf3onif
/** One prop a Svelte part destructures from $props(). */
export interface DeclaredProp {
	name: string;
	/** Its default, as written. */
	fallback?: string;
	/** A user may leave it out: it has a default or its type marks it optional. */
	optional: boolean;
}

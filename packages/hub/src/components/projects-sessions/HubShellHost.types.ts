import type { Snippet } from 'svelte';

/**
 * Host inputs. The shell snippet frames the children only when the caller
 * supplies one and `pathname` is a known shell route; otherwise the
 * children render unchanged. There is no enable flag: supplying the shell
 * is the caller's decision, and the live layout supplies none.
 */
export interface HubShellHostProps {
	children: Snippet;
	shell?: Snippet;
	pathname: string;
}

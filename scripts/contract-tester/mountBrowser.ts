// @harness-uid u_yflbkthxj7
import { createRawSnippet, mount, tick, type Component } from 'svelte';

export async function mountFixture(
	component: Component,
	props: Record<string, unknown>,
	slots: Record<string, string>
) {
	const snippets = Object.fromEntries(
		Object.entries(slots).map(([name, text]) => [
			name,
			createRawSnippet(() => ({ render: () => `<span>${escapeText(text)}</span>` }))
		])
	);
	mount(component, { target: document.body, props: { ...props, ...snippets } });
	await tick();
}

function escapeText(text: string): string {
	return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

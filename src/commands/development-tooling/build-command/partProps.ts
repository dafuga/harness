// @harness-uid u_kw7hf3onif
const scriptBlocks = /<script\b[^>]*>([\s\S]*?)<\/script>/g;
const limit = 1500;

/** Pure: how a built Svelte part declares its props, quoted for the brief of a part that composes it. */
export function declaredProps(source: string | undefined): string {
	if (source === undefined) return 'not found on the build branch';
	const script = instanceScript(source);
	if (script === undefined) return 'none; it takes no props';
	const shown = script.length > limit ? `${script.slice(0, limit)}\n… (cut)` : script;
	return 'its script as built:\n' + shown.replace(/^/gm, '    ');
}

/** The script block that reads the props; a part's module example block may stand before it. */
function instanceScript(source: string): string | undefined {
	for (const block of source.matchAll(scriptBlocks)) {
		const script = block[1].trim();
		if (script.includes('$props(')) return script;
	}
	return undefined;
}

// @harness-uid u_kw7hf3onif
const scriptBlock = /<script\b[^>]*>([\s\S]*?)<\/script>/;
const limit = 1500;

/** Pure: how a built Svelte part declares its props, quoted for the brief of a part that composes it. */
export function declaredProps(source: string | undefined): string {
	if (source === undefined) return 'not found on the build branch';
	const script = (scriptBlock.exec(source)?.[1] ?? '').trim();
	if (!script.includes('$props(')) return 'none; it takes no props';
	const shown = script.length > limit ? `${script.slice(0, limit)}\n… (cut)` : script;
	return 'its script as built:\n' + shown.replace(/^/gm, '    ');
}

// @harness-uid u_kw7hf3onif
/** The canvas `harness design <kind> <name>` draws a target into: its name in kebab case. */
export function drawnCanvasName(name: string): string {
	return name
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[^A-Za-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.toLowerCase();
}

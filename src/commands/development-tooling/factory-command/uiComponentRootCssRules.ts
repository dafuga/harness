export interface SharedComponentRootCssRule {
	readonly id:
		| 'require-root-width-100'
		| 'no-auto-margin'
		| 'no-page-max-width'
		| 'no-viewport-height'
		| 'no-redefined-hx-tokens';
	readonly finding: string;
	readonly prompt: string;
}

/**
 * Single source of truth for all hard static CSS rules enforced by `verifyUi` (`checkComponentStaticCss`)
 * on shared/non-shell component roots. Both the check and the first-attempt prompt read from this list
 * so they cannot drift apart.
 */
export const SHARED_COMPONENT_ROOT_CSS_RULES: readonly SharedComponentRootCssRule[] = [
	{
		id: 'require-root-width-100',
		finding:
			'Shared component root CSS must set width: 100% so it fills its parent in block, flex-center, and grid-center containers',
		prompt:
			'Write `width: 100%; box-sizing: border-box;` on the component root selector in a top-level `<style>` rule (outside `@media`, e.g. `.my-root { width: 100%; box-sizing: border-box; }`).'
	},
	{
		id: 'no-auto-margin',
		finding:
			'Shared component sets auto margins (e.g. margin: 0 auto); remove auto margins so the owning page controls alignment and width',
		prompt:
			'Do NOT set auto margins (`margin: 0 auto`, `margin-inline: auto`, `margin-left/right: auto`) on the component root.'
	},
	{
		id: 'no-page-max-width',
		finding:
			'Shared component sets a page-level max-width (>=600px); remove page max-width and use width: 100% so the component fills its parent container',
		prompt:
			'Do NOT set a page-level `max-width` (>=600px) on the component root; use `width: 100%` so the parent controls width.'
	},
	{
		id: 'no-viewport-height',
		finding:
			'Component sets 100vh/100dvh viewport height on a non-shell component; size the component to its own content height instead',
		prompt:
			'Do NOT set `height: 100vh`/`100dvh` or `min-height: 100vh`/`100dvh` on a non-shell component; size to content height.'
	},
	{
		id: 'no-redefined-hx-tokens',
		finding:
			'never redefine --hx-* tokens or literal colors for them — inherit them from the shared Hub stylesheet',
		prompt:
			'Do NOT redefine `--hx-*` custom properties in `<style>`; inherit them from the shared Hub stylesheet.'
	}
] as const;

export const SHARED_COMPONENT_ROOT_CSS_RULE_BY_ID: Readonly<
	Record<SharedComponentRootCssRule['id'], SharedComponentRootCssRule>
> = Object.fromEntries(SHARED_COMPONENT_ROOT_CSS_RULES.map((r) => [r.id, r])) as Readonly<
	Record<SharedComponentRootCssRule['id'], SharedComponentRootCssRule>
>;

/** Concise top-of-prompt checklist for shared/non-shell components, derived from the exact `verifyUi` rule constants. */
export function sharedComponentRootCssPromptSection(plan: { kind?: string; target?: string }): string {
	if (plan.kind !== 'component' || plan.target?.endsWith('Shell')) return '';
	return [
		'Shared component root CSS (HARD CHECKS in verifyUi — put `width: 100%;` on the root selector on attempt 0):',
		...SHARED_COMPONENT_ROOT_CSS_RULES.map((r) => `- ${r.prompt} [${r.finding}]`)
	].join('\n');
}

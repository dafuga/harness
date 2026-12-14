// @harness-uid u_aer3gdg2g2
import type { AST } from 'svelte/compiler';

const layoutProperty =
	/^(?:display|box-sizing|position|inset(?:-(?:block|inline)(?:-(?:start|end))?)?|top|right|bottom|left|(?:min-|max-)?(?:width|height|inline-size|block-size)|(?:row-|column-)?gap|(?:margin|padding)(?:-(?:top|right|bottom|left|(?:block|inline)(?:-(?:start|end))?))?|flex(?:-(?:basis|direction|flow|grow|shrink|wrap))?|grid(?:-(?:area|auto-(?:columns|rows|flow)|(?:template|column|row)(?:-(?:columns|rows|areas|start|end))?))?|(?:align|justify|place)-(?:items|content|self)|order|aspect-ratio)$/;
const layoutWord =
	/^(?:none|block|inline|inline-block|inline-flex|inline-grid|contents|flex|grid|border-box|content-box|static|relative|absolute|sticky|auto|min-content|max-content|fit-content|normal|inherit|initial|unset|subgrid|wrap|wrap-reverse|nowrap|row|row-reverse|column|column-reverse|dense|start|end|center|stretch|baseline|self-start|self-end|flex-start|flex-end|space-between|space-around|space-evenly|auto-fit|auto-fill)$/;

/** Structural CSS can use keywords, ratios, percentages, grid fractions and shared tokens. */
function layoutValue(value: string): boolean {
	const operands = value
		.replace(/var\(\s*--hx-[a-z0-9-]+\s*\)/g, '0')
		.replace(/\b(?:repeat|minmax|fit-content|calc|clamp|min|max)\(/g, '(')
		.split(/[\s,()/]+/)
		.filter(Boolean);
	return (
		operands.length > 0 &&
		operands.every(
			(operand) =>
				layoutWord.test(operand) ||
				/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:%|fr)?$/.test(operand) ||
				/^[+*-]$/.test(operand)
		)
	);
}

/** Accept only scoped layout rules. Imports, global selectors and generated content fail. */
export function wireStyles(sheet: AST.CSS.StyleSheet | null): string[] {
	const unsupported: string[] = [];
	function inspect(children: AST.CSS.Block['children']) {
		for (const node of children) {
			if (node.type === 'Declaration') {
				if (!layoutProperty.test(node.property) || !layoutValue(node.value))
					unsupported.push(node.property);
			} else if (node.type === 'Atrule') {
				if (!['media', 'container', 'supports'].includes(node.name) || !node.block)
					unsupported.push('@' + node.name);
				else inspect(node.block.children);
			} else {
				const selectors = node.prelude.children.flatMap((selector) =>
					selector.children.flatMap((relative) => relative.selectors)
				);
				if (
					selectors.some(
						(selector) =>
							selector.type === 'PseudoElementSelector' ||
							(selector.type === 'PseudoClassSelector' && selector.name === 'global')
					)
				)
					unsupported.push('global selector or pseudo-element');
				inspect(node.block.children);
			}
		}
	}
	if (sheet) inspect(sheet.children);
	return unsupported;
}

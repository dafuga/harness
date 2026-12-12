import { expect, test } from 'vitest';
import { styleTokenViolations } from '../packages/reports/test/config/shared-primitives/styleTokenAudit';
import { assertUiStyleTokens } from '../src/commands/development-tooling/factory-command/factoryUiStyleGuard';

const catalog = { tokens: ['--hx-text', '--hx-space-3'], breakpoints: [640] };
const file = (content: string, path = 'Card.svelte') => ({ path, content });
const code = (...files: unknown[]) => JSON.stringify({ files });
const style = (css: string) => '<style>.card {' + css + '}</style>';
const check = (source: string) => assertUiStyleTokens(code(file(source)), catalog);

test.each([
	'border: 1px solid var(--hx-text)',
	'padding: 0 var(--hx-space-3)',
	'margin: -2px',
	'color: var(--hx-text, var(--private, #aaa))',
	'color: currentColor',
	'color: RebeccaPurple',
	'background: color-mix(in srgb, var(--hx-text) 20%, transparent)',
	'fill: url(#c0ffee)',
	'border-radius: 50%',
	'font-family: monospace',
	'font: inherit',
	'line-height: 1.4',
	'font-weight: 600',
	'letter-spacing: .2em',
	'z-index: 3',
	'opacity: .5',
	'filter: brightness(.9)',
	'transition: color .15s ease',
	'animation: spin linear infinite',
	'--hx-text: 900',
	'--hx-local: var(--hx-text)',
	'--private: 3rem',
	'width: 44px; height: 20px; grid-template-columns: 2ch 1fr',
	'padding: 0px'
])('matches Reports declaration admission for %s', (declaration) => {
	const source = style(declaration);
	const reject = styleTokenViolations(source, 'Card.svelte').length > 0;
	if (reject) expect(() => check(source)).toThrow(/design|override/);
	else check(source);
});

test.each([
	'<div style="background: #fff"></div>',
	'<span style:color="blue"></span>',
	'<svg><path fill="#fff"/></svg>',
	'<svg><path stroke="red"/></svg>',
	'<div color="hsl(0 0% 50%)"></div>'
])('checks nested literal attributes in later files %s', (source) => {
	expect(() =>
		assertUiStyleTokens(
			code(file('<p/>'), file('{#if show}' + source + '{/if}', 'B.svelte')),
			catalog
		)
	).toThrow(/files\[1\].content.*design/);
});

test('parses without executing and preserves dynamic geometry and approved paints', () => {
	check(
		'<script>throw new Error("never execute")</script><svg style:width={size}><path fill="var(--hx-text)" stroke="currentColor"/></svg>'
	);
});

test.each(['media', 'container'])(
	'checks %s min/max dimensions against the supplied thresholds',
	(rule) => {
		const query = (n: number) =>
			'<style>@' +
			rule +
			' (min-height: 639px) and (max-width: ' +
			n +
			'px) { .a {width: 45px} }</style>';
		check(query(641));
		expect(() => check(query(600))).toThrow(/breakpoint/);
	}
);

test.each(['<p title="var( --hx-private)"/>', style('width:var(--hx-text,var(--hx-missing))')])(
	'checks public references throughout source %s',
	(source) => {
		expect(() => check(source)).toThrow(/public token/);
	}
);

test.each([
	'invalid',
	'null',
	'[]',
	'{}',
	code(),
	code(null),
	code(file('<p/>'), {}),
	code(file(' ')),
	code(file('x', '../X.svelte')),
	code(file('x', 'X.css')),
	code(file('x'), file('y')),
	code({ ...file('x'), extra: true }),
	code(file('<div>')),
	code(file('<p style="bad"/>'))
])('rejects malformed input %# without reflecting generated text', (input) => {
	expect(() => assertUiStyleTokens(input, catalog)).toThrow(/^code(?:\.files.*)? invalid/);
});

test('does not echo parser diagnostics, generated paths or values', () => {
	expect(() => assertUiStyleTokens(code(file('<p>private', 'Private.svelte')), catalog)).toThrow(
		/^code\.files\[0\]\.content invalid syntax$/
	);
});

test.each([
	{ tokens: [], breakpoints: [640] },
	{ tokens: ['--hx-text'], breakpoints: [] },
	{ tokens: ['bad'], breakpoints: [640] },
	{ tokens: ['--hx-text'], breakpoints: [NaN] }
])('rejects malformed catalog %#', (invalid) => {
	expect(() => assertUiStyleTokens(code(file('<p/>')), invalid)).toThrow(/catalog/);
});

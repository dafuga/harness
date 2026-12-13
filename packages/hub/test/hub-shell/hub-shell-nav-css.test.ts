import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

// Option B HubPagesShell sidebar labels are plain anchors in the built
// shell, so browser defaults must never underline them. The design
// artboards draw buttons; the build template must carry the same rule
// into anchor CSS, including visited and hover, with focus preserved.
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (path: string) => readFileSync(new URL(path, 'file://' + root), 'utf8');

const builtCss = [
	'packages/reports/src/built/components/HubPagesShell.css',
	'packages/reports/src/built/components/HubPagesShell.layout.css'
]
	.map(read)
	.join('\n');
const artboards = ['desktop', 'tablet', 'phone']
	.map((name) => read(`designs/hub-pages-shell/HubPagesShell-${name}.html`))
	.join('\n');
const wiringPrompts = read('src/commands/development-tooling/factory-command/uiWiringRunPrompts.ts');

describe('hub shell navigation label styling', () => {
	test('built shell CSS removes underlines from nav items in every state', () => {
		expect(builtCss).not.toMatch(/text-decoration\s*:\s*underline/i);
		expect(builtCss).toMatch(/\.nav-item\s*\{[^}]*text-decoration\s*:\s*none/);
		expect(builtCss).toMatch(/\.nav-item:visited[^{]*\{[^}]*text-decoration\s*:\s*none/);
		expect(builtCss).toMatch(/\.nav-item:hover[^{]*\{[^}]*text-decoration\s*:\s*none/);
	});

	test('built shell CSS keeps a visible keyboard focus treatment', () => {
		expect(builtCss).toMatch(/\.nav-item:focus-visible\s*\{[^}]*outline\s*:/);
	});

	test('Option B design inputs and the build template carry the same rule', () => {
		expect(artboards).not.toMatch(/text-decoration\s*:\s*underline/i);
		expect(artboards).toMatch(/\.nav-item\s*\{[^}]*text-decoration\s*:\s*none/);
		expect(artboards).toMatch(/\.nav-item:focus-visible\s*\{[^}]*outline\s*:/);
		expect(wiringPrompts).toContain('text-decoration:none');
		expect(wiringPrompts).toContain(':visited');
		expect(wiringPrompts).toContain(':focus-visible');
	});
});

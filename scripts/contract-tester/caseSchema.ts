// @harness-uid u_7pdzn43rsi
import { z } from 'zod';

const name = z.string().regex(/^[A-Za-z_$][\w$]*$/);
const id = z.string().regex(/^[a-z0-9][a-z0-9.-]*$/);
const text = z.string().min(1);
const props = z.record(z.string(), z.json());

const error = z.strictObject({ class: name, message: z.string(), source: text.optional() });
const returns = z.union([
	z.strictObject({ value: z.json() }),
	z.strictObject({ undefined: z.literal(true) })
]);
const outcome = z.union([returns, z.strictObject({ throws: error })]);
const argument = z.union([
	z.strictObject({ value: z.json() }),
	z.strictObject({ undefined: z.literal(true) }),
	z.strictObject({ fake: id }),
	z.strictObject({ workspace: z.literal('empty-git') })
]);
const args = z.array(argument);
const fixtureRef = z.strictObject({ fixture: id });
const callInput = z.strictObject({ args });
const browserInput = z.strictObject({ props });
const cliTarget = z.strictObject({ source: text, export: name, method: name.optional() });
const callTarget = cliTarget.extend({ access: z.enum(['get', 'static']).optional() });
const constructor = z.strictObject({ source: text, export: name });
const interaction = z.strictObject({
	provider: id,
	operation: text,
	args: z.array(z.json()),
	expect: z.union([returns, z.strictObject({ throws: error.omit({ source: true }) })])
});
const ariaRole = z.enum([
	'alert',
	'alertdialog',
	'application',
	'article',
	'banner',
	'blockquote',
	'button',
	'caption',
	'cell',
	'checkbox',
	'code',
	'columnheader',
	'combobox',
	'complementary',
	'contentinfo',
	'definition',
	'deletion',
	'dialog',
	'directory',
	'document',
	'emphasis',
	'feed',
	'figure',
	'form',
	'generic',
	'grid',
	'gridcell',
	'group',
	'heading',
	'img',
	'insertion',
	'link',
	'list',
	'listbox',
	'listitem',
	'log',
	'main',
	'marquee',
	'math',
	'meter',
	'menu',
	'menubar',
	'menuitem',
	'menuitemcheckbox',
	'menuitemradio',
	'navigation',
	'none',
	'note',
	'option',
	'paragraph',
	'presentation',
	'progressbar',
	'radio',
	'radiogroup',
	'region',
	'row',
	'rowgroup',
	'rowheader',
	'scrollbar',
	'search',
	'searchbox',
	'separator',
	'slider',
	'spinbutton',
	'status',
	'strong',
	'subscript',
	'superscript',
	'switch',
	'tab',
	'table',
	'tablist',
	'tabpanel',
	'term',
	'textbox',
	'time',
	'timer',
	'toolbar',
	'tooltip',
	'tree',
	'treegrid',
	'treeitem'
]);

const selector = z.union([
	z.strictObject({ role: ariaRole, name: z.string().optional() }),
	z.strictObject({ label: text })
]);
const action = z.discriminatedUnion('action', [
	z.strictObject({ action: z.literal('click'), target: selector }),
	z.strictObject({ action: z.literal('type'), target: selector, text })
]);
const observation = z.union([
	z.strictObject({ text, visible: z.boolean().default(true) }),
	z.strictObject({ target: selector, visible: z.boolean().default(true) }),
	z.strictObject({ target: selector, value: z.string() }),
	z.strictObject({ target: selector, checked: z.boolean() })
]);

const call = z.strictObject({
	id,
	kind: z.literal('call'),
	target: callTarget,
	construct: args.optional(),
	input: z.union([callInput, fixtureRef]),
	fakes: z.array(interaction).default([]),
	expect: outcome
});
const cli = z.strictObject({
	id,
	kind: z.literal('cli'),
	target: cliTarget,
	construct: args.optional(),
	argv: z.array(z.string()),
	fakes: z.array(interaction).default([]),
	expect: z.strictObject({ exit: z.int().min(0).max(255), stdout: z.string(), stderr: z.string() })
});
const browser = z.strictObject({
	id,
	kind: z.literal('browser'),
	target: constructor,
	input: z.union([browserInput, fixtureRef]),
	slots: z.record(name, z.string()).default({}),
	steps: z.array(action),
	expect: z.array(observation).min(1)
});

export const suiteSchema = z.strictObject({
	schemaVersion: z.literal(1),
	fixtures: z.record(id, z.union([callInput, browserInput])).default({}),
	modules: z
		.array(
			z.strictObject({
				unit: id,
				cases: z.array(z.discriminatedUnion('kind', [call, cli, browser])).min(1)
			})
		)
		.min(1)
});

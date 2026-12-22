import { boundNames, childNodes, walk } from './writtenSyntax';
import type { SyntaxNode, WrittenPiece, WrittenScope } from './writtenParts.types';

/** Approval, sign-in and secrets: their code is never written by a model. */
export const guarded =
	/^(NativeApproval|EmailProof\w*|SignIn\w*|VaultRequest|SecretForm|SecureBrowser|DraftCard|Merges\w*)$/;
const pureCalls = new Set([
	...['map', 'filter', 'slice', 'includes', 'trim', 'join', 'at', 'some', 'every', 'find'],
	...['toString', 'toLocaleString', 'toUpperCase', 'toLowerCase', 'startsWith', 'endsWith']
]);
const pureNames = new Set(['Array', 'Boolean', 'Number', 'String', 'Math', 'undefined']);
const pictures =
	/^(hx-)?(img|image|picture|video|audio|canvas|iframe|object|embed|script|link|form)$/i;
const addresses = /^(xlink:)?(href|src|srcset|srcdoc|action|formaction|poster|data|ping|style)$/i;
const outside = /[a-z][a-z\d+.-]*:\/\/|^\s*\/\/|^\s*(javascript|data|blob|mailto|tel|sms):/i;
const component = /^(?:\.{1,2}\/(?:[\w-]+\/)*|\$reports\/components\/(?:[\w-]+\/)*)(\w+)\.svelte$/;
const types = /^(?:\.{1,2}\/|\$reports\/)(?:[\w.-]+\/)*[\w.-]+\.types$/;

const forbidden: Record<string, string> = {
	...{ AssignmentExpression: 'It sets a value', UpdateExpression: 'It sets a value' },
	...{ AwaitExpression: 'It waits for something', NewExpression: 'It makes an object' },
	...{ ImportExpression: 'It loads code', MetaProperty: 'It asks where it runs' },
	...{ TaggedTemplateExpression: 'It calls a tag', FunctionExpression: 'It adds a function' },
	...{ ClassExpression: 'It adds a class', ThisExpression: 'It uses this' },
	...{ HtmlTag: 'It adds raw HTML', DebugTag: 'It adds a debugger', AttachTag: 'It attaches code' },
	...{ SpreadAttribute: 'It passes unnamed props', UseDirective: 'It attaches code' },
	...{ BindDirective: 'It binds a value', OnDirective: 'It uses an old event form' },
	...{ AwaitBlock: 'It waits for something', Outer: 'It adds a module script or options' }
};

/** The object, method and arguments of a call that only reads values. */
function badCall(node: SyntaxNode, handler: boolean, callbacks: ReadonlySet<string>) {
	const callee = node.callee as SyntaxNode;
	if (callee.type === 'Identifier') {
		const name = String(callee.name);
		if (name === '$derived' || ['String', 'Number', 'Boolean', 'Array'].includes(name)) return;
		return handler && callbacks.has(name) ? undefined : 'It calls ' + name;
	}
	const method = callee.type === 'MemberExpression' ? (callee.property as SyntaxNode) : undefined;
	const pure = method && !callee.computed && pureCalls.has(String(method.name));
	return pure ? undefined : 'It calls something unknown';
}

/** Names an expression reads that nobody gave it, and every form that does more than draw. */
function readsOnly(
	node: SyntaxNode,
	{ handler, names, callbacks }: { handler: boolean; names: Set<string>; callbacks: Set<string> }
): string[] {
	const problem = forbidden[node.type];
	if (problem) return [problem];
	if (/^TS/.test(node.type) && !node.expression) return [];
	const known = new Set(names);
	const inside = (child: SyntaxNode) => readsOnly(child, { handler, names: known, callbacks });
	if (node.type === 'Identifier') {
		const name = String(node.name);
		return names.has(name) || pureNames.has(name) ? [] : ['It uses ' + name + ', which is no prop'];
	}
	if (node.type === 'Literal' || node.type === 'TemplateElement' || node.type === 'Text') {
		const text = String(node.raw ?? node.data ?? (node.value as { raw?: string })?.raw ?? '');
		return outside.test(text.replace(/^['"`]/, '')) ? ['It holds an outside address'] : [];
	}
	if (node.type === 'MemberExpression') {
		const property = node.property as SyntaxNode;
		if (node.computed && typeof property.value !== 'number')
			return ['It reads a member by a computed name'];
		if (/^(constructor|prototype|__\w+__)$/.test(String(property.name)))
			return ['It reads ' + String(property.name)];
		return inside(node.object as SyntaxNode);
	}
	if (node.type === 'Property')
		return node.computed ? ['It uses a computed name'] : inside(node.value as SyntaxNode);
	if (node.type === 'CallExpression') {
		const bad = badCall(node, handler, callbacks);
		if (bad) return [bad];
		const callee = node.callee as SyntaxNode;
		const from = callee.type === 'MemberExpression' ? [callee.object as SyntaxNode] : [];
		return [...from, ...(node.arguments as SyntaxNode[])].flatMap(inside);
	}
	if (node.type === 'ArrowFunctionExpression') {
		if (node.async) return ['It waits for something'];
		for (const param of node.params as SyntaxNode[])
			for (const name of boundNames(param)) known.add(name);
		if ((node.body as SyntaxNode).type === 'BlockStatement')
			return ['It adds a function with steps'];
		return inside(node.body as SyntaxNode);
	}
	return childNodes(node).flatMap(inside);
}

function badImport(node: SyntaxNode) {
	const from = String((node.source as SyntaxNode).value);
	const drawn = component.exec(from);
	if (drawn) return guarded.test(drawn[1]) ? [drawn[1] + ' may not be added'] : [];
	return node.importKind === 'type' && types.test(from) ? [] : ['It imports ' + from];
}

function badScript(node: SyntaxNode, scope: WrittenScope) {
	if (node.type === 'ImportDeclaration') return badImport(node);
	if (node.type === 'Property' || node.type === 'AssignmentPattern') {
		const value = (node.type === 'Property' ? node.value : node) as SyntaxNode;
		if (value.type === 'Identifier') return [];
		return value.type === 'AssignmentPattern'
			? readsOnly(value.right as SyntaxNode, { ...scope, handler: false })
			: ['A new prop is not a plain name'];
	}
	if (/^TS/.test(node.type)) return [];
	if (node.type !== 'VariableDeclaration' || node.kind !== 'const')
		return ['It adds script that does more than read a value'];
	return (node.declarations as SyntaxNode[]).flatMap((entry) =>
		readsOnly(entry.init as SyntaxNode, { ...scope, handler: false })
	);
}

function badAttribute(node: SyntaxNode, scope: WrittenScope) {
	const name = String(node.name ?? '');
	if (forbidden[node.type]) return [forbidden[node.type]];
	if (node.type !== 'Attribute' && node.type !== 'ClassDirective') return ['It uses ' + node.type];
	if (addresses.test(name)) return ['It sets ' + name];
	const handler = /^on/i.test(name);
	if (handler && name !== 'onclick') return ['It listens to ' + name];
	const values = childNodes(node).flatMap((child) =>
		child.type === 'ExpressionTag' ? [child.expression as SyntaxNode] : [child]
	);
	if (handler)
		for (const value of values) {
			const arrow = value.type === 'ArrowFunctionExpression';
			const body = arrow ? (value.body as SyntaxNode) : value;
			if (arrow && body.type !== 'CallExpression')
				return ['A button does something else than call what the part receives'];
			const called = body.type === 'CallExpression' ? (body.callee as SyntaxNode) : body;
			if (called.type !== 'Identifier' || !scope.callbacks.has(String(called.name)))
				return ['A button calls something the part does not receive'];
		}
	return values.flatMap((value) => readsOnly(value, { ...scope, handler }));
}

function badMarkup(node: SyntaxNode, scope: WrittenScope) {
	if (forbidden[node.type]) return [forbidden[node.type]];
	if (node.type === 'StyleRule') return [];
	const read = (value: unknown) =>
		value ? readsOnly(value as SyntaxNode, { ...scope, handler: false }) : [];
	if (node.type === 'IfBlock') {
		const test = node.test as SyntaxNode;
		let reads = false;
		walk(test, (child) => {
			if (child.type === 'Identifier' && scope.names.has(String(child.name))) reads = true;
		});
		return reads ? read(test) : ['A condition is always the same'];
	}
	if (node.type === 'EachBlock') return [...read(node.expression), ...read(node.key)];
	if (node.type === 'KeyBlock') return read(node.expression);
	if (node.type === 'SnippetBlock') return [];
	if (/Attribute$|Directive$/.test(node.type)) return badAttribute(node, scope);
	if (node.type === 'Text') return readsOnly(node, { ...scope, handler: false });
	if (node.type === 'RenderTag' || node.type === 'ConstTag')
		return ['It uses ' + node.type + ' in a new place'];
	if (/Tag$/.test(node.type)) return read(node.expression);
	const name = String(node.name);
	if (pictures.test(name)) return ['It draws a ' + name];
	return node.type === 'Component' || /^hx-[a-z\d-]+$/.test(name) ? [] : ['It adds ' + name];
}

/** What is wrong with one piece a model added. */
export function badPiece({ node, text }: WrittenPiece, scope: WrittenScope) {
	if (text.startsWith('style '))
		return /url\(|@import|expression\(|\\/i.test(text) ? ['A style loads something'] : [];
	return /^(prop|script) /.test(text) ? badScript(node, scope) : badMarkup(node, scope);
}

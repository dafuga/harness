// @harness-uid u_ccp7eb3snd
import { UnsupportedFieldUsage } from './uiFieldRefusal';
import { parse, type AST } from 'svelte/compiler';
import ts from 'typescript';

function stateValue(rhs: string, type: ts.TypeNode | undefined, file: ts.SourceFile) {
	if (
		!type ||
		!ts.isUnionTypeNode(type) ||
		!type.types.every((t) => ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal))
	)
		return rhs;
	return rhs.replace(/^\$state\s*\(/, () => '$state<' + type.getText(file) + '>(');
}
function variables(statement: ts.VariableStatement, file: ts.SourceFile) {
	const legacy = statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
	return statement.declarationList.declarations
		.map((d) => {
			const name = d.name.getText(file);
			const value = d.initializer?.getText(file);
			if (legacy && ts.isIdentifier(d.name)) return 'const ' + name + '=__props.' + name + ';';
			if (!value) throw new UnsupportedFieldUsage();
			let rhs = /^\$props\s*\(\s*\)$/.test(value) ? '__props' : value;
			const state =
				d.initializer &&
				ts.isCallExpression(d.initializer) &&
				d.initializer.expression.getText(file) === '$state';
			if (state) rhs = stateValue(rhs, d.type, file);
			return (state ? 'let ' : 'const ') + name + '=(' + rhs + ');';
		})
		.join('\n');
}

function typesOnly(clause: ts.ImportClause | undefined) {
	if (!clause || clause.name) return false;
	const list = clause.namedBindings;
	if (!list || !ts.isNamedImports(list)) return false;
	return (
		clause.isTypeOnly || (list.elements.length > 0 && list.elements.every((e) => e.isTypeOnly))
	);
}
function script(text: string) {
	const file = ts.createSourceFile('instance.ts', text, ts.ScriptTarget.Latest, true);
	return file.statements
		.map((s) => {
			if (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isEmptyStatement(s))
				return '';
			if (ts.isImportDeclaration(s) && typesOnly(s.importClause)) return '';
			if (ts.isVariableStatement(s)) return variables(s, file);
			if (ts.isFunctionDeclaration(s) && s.name && s.body) return s.getText(file);
			throw new UnsupportedFieldUsage();
		})
		.join('\n');
}

// Preserve lexical bindings and narrowing. The virtual TypeScript is checked, never emitted.
class Scope {
	constructor(private readonly source: string) {}
	text(node: unknown) {
		const n = node as { start: number; end: number };
		if (!Number.isInteger(n.start) || !Number.isInteger(n.end)) throw Error();
		return this.source.slice(n.start, n.end);
	}
	fragment(f: AST.Fragment): string {
		return '{\n' + this.nodes(f.nodes) + '\n}';
	}
	private nodes(nodes: AST.TemplateNode[]): string {
		const ordered = [
			...nodes.filter((n) => n.type === 'SnippetBlock'),
			...nodes.filter((n) => n.type !== 'SnippetBlock')
		];
		return ordered.map((n) => this.visit(n)).join('\n');
	}
	private each(n: AST.EachBlock) {
		if (!n.context) throw new UnsupportedFieldUsage();
		const binding = this.text(n.context) + (n.index ? ',' + n.index : '');
		const key = n.key ? '(' + this.text(n.key) + ');' : '';
		const list = this.text(n.expression);
		const loop = `__each((${list}),(${binding})=>{${key}${this.fragment(n.body)}});`;
		return loop + (n.fallback ? this.fragment(n.fallback) : '');
	}
	private visit(n: AST.TemplateNode): string {
		switch (n.type) {
			case 'Text':
			case 'Comment':
				return '';
			case 'IfBlock':
				return (
					'if(' +
					this.text(n.test) +
					')' +
					this.fragment(n.consequent) +
					(n.alternate ? 'else ' + this.fragment(n.alternate) : '')
				);
			case 'SnippetBlock': {
				const args = n.parameters.map((p) => this.text(p)).join(',');
				return (
					'const ' +
					this.text(n.expression) +
					'=__snippet((' +
					args +
					')=>' +
					this.fragment(n.body) +
					');'
				);
			}
			case 'EachBlock':
				return this.each(n);
			case 'ConstTag':
				return 'const ' + this.text(n.declaration.declarations[0]) + ';';
			case 'KeyBlock':
				return '(' + this.text(n.expression) + ');' + this.fragment(n.fragment);
			default:
				return this.content(n);
		}
	}
	private content(n: AST.TemplateNode): string {
		if (n.type === 'Attribute' || n.type === 'StyleDirective') {
			if (n.value === true) return '';
			return this.nodes(Array.isArray(n.value) ? n.value : [n.value]);
		}
		return this.elementOrExpression(n);
	}
	private elementOrExpression(n: AST.TemplateNode): string {
		if ('attributes' in n && 'fragment' in n && elements.has(n.type)) {
			if (n.type === 'Component' && n.name.includes('.')) throw new UnsupportedFieldUsage();
			return this.nodes(n.attributes) + this.fragment(n.fragment);
		}
		if ('expression' in n && expressions.has(n.type))
			return n.expression ? '(' + this.text(n.expression) + ');' : '';
		throw new UnsupportedFieldUsage();
	}
}
const elements = new Set(['RegularElement', 'Component', 'SvelteFragment', 'SvelteHead']);
const expressions = new Set([
	'SpreadAttribute',
	'ExpressionTag',
	'HtmlTag',
	'RenderTag',
	'ClassDirective',
	'BindDirective',
	'OnDirective'
]);
export function fieldProgram(source: string) {
	const root = parse(source, { modern: true });
	if (root.module || /@ts-|\b__(?:props|each|snippet)\b/.test(source))
		throw new UnsupportedFieldUsage();
	const scope = new Scope(source);
	const declarations = root.instance ? script(scope.text(root.instance.content)) : '';
	return declarations + '\n' + scope.fragment(root.fragment);
}

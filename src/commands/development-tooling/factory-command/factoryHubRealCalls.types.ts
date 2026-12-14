import type ts from 'typescript';

export interface HubRealCtx {
	root: string;
	checker: ts.TypeChecker;
	program: ts.Program;
	posts: Map<string, ts.ObjectLiteralExpression[]>;
}

export type PathEnv = Map<string, ts.Node | undefined>;
export type PathHelper = ts.FunctionDeclaration | ts.ArrowFunction;

import type ts from 'typescript';

export type UiTypeResolver = (specifier: string, fromPath: string) => ts.SourceFile | undefined;

export type Scope = {
	file: ts.SourceFile;
	path: string;
	resolve?: UiTypeResolver;
	expanding: Set<string>;
};

export type Declaration = ts.InterfaceDeclaration | ts.TypeAliasDeclaration;

export type PropFields = { name: string; type: string; optional: boolean }[];

export type Link = { exported?: string; from: string };

export type Resolved = { file: ts.SourceFile; path: string; decl: Declaration };

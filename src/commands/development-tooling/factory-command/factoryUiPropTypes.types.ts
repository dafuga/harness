// @harness-uid u_kw7hf3onif
import type { InterfaceDeclaration, SourceFile, TypeAliasDeclaration } from 'typescript';

export type UiTypeResolver = (specifier: string, fromPath: string) => SourceFile | undefined;

export type Scope = {
	file: SourceFile;
	path: string;
	resolve?: UiTypeResolver;
	expanding: Set<string>;
};

export type Declaration = InterfaceDeclaration | TypeAliasDeclaration;

export type PropFields = { name: string; type: string; optional: boolean }[];

export type Link = { exported?: string; from: string };

export type Resolved = { file: SourceFile; path: string; decl: Declaration };

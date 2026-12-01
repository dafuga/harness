import { basename, dirname, join } from 'node:path';
import ts from 'typescript';

export interface ProofProgram {
	/** Error diagnostics in the unit's own source files (syntax and semantics). */
	sourceErrors: string[];
	/** Error count per 0-based line of the proof file. */
	proofLineErrors: Map<number, string[]>;
	/** Exported type names and value-export names of `typeFile`. */
	exportedTypes: Set<string>;
	valueExports: string[];
}

const BASE_OPTIONS: ts.CompilerOptions = {
	strict: true,
	target: ts.ScriptTarget.ESNext,
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler
};
const parsedCache = new Map<string, ts.SourceFile>();

function compilerOptions(file: string): ts.CompilerOptions {
	const configPath = ts.findConfigFile(dirname(file), ts.sys.fileExists);
	let fromConfig: ts.CompilerOptions = {};
	if (configPath) {
		const host = { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} };
		fromConfig = ts.getParsedCommandLineOfConfigFile(configPath, {}, host)?.options ?? {};
	}
	return {
		...BASE_OPTIONS,
		...fromConfig,
		noEmit: true,
		skipLibCheck: true,
		allowImportingTsExtensions: true
	};
}

function createHost(options: ts.CompilerOptions, proofPath: string, proofText: string) {
	const host = ts.createCompilerHost(options, true);
	const getSourceFile = host.getSourceFile.bind(host);
	host.getSourceFile = (name, version, onError) => {
		if (name === proofPath) return ts.createSourceFile(name, proofText, version, true);
		const key = `${name}\u0000${JSON.stringify(version)}`;
		const cached = parsedCache.get(key);
		if (cached) return cached;
		const sf = getSourceFile(name, version, onError);
		if (sf && name.includes('/node_modules/')) parsedCache.set(key, sf);
		return sf;
	};
	const fileExists = host.fileExists.bind(host);
	host.fileExists = (name) => name === proofPath || fileExists(name);
	const readFile = host.readFile.bind(host);
	host.readFile = (name) => (name === proofPath ? proofText : readFile(name));
	return host;
}

function describe(d: ts.Diagnostic): string {
	const text = ts.flattenDiagnosticMessageText(d.messageText, ' ');
	if (!d.file || d.start === undefined) return `TS${d.code}: ${text}`;
	const { line } = d.file.getLineAndCharacterOfPosition(d.start);
	return `${basename(d.file.fileName)}:${line + 1} TS${d.code}: ${text}`;
}

function isTypeOnlyExport(sym: ts.Symbol): boolean {
	return (sym.declarations ?? []).some(
		(d) => ts.isExportSpecifier(d) && (d.isTypeOnly || d.parent.parent.isTypeOnly)
	);
}

function readExports(checker: ts.TypeChecker, sf: ts.SourceFile | undefined) {
	const exportedTypes = new Set<string>();
	const valueExports: string[] = [];
	const moduleSymbol = sf ? checker.getSymbolAtLocation(sf) : undefined;
	for (const sym of moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : []) {
		const target = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
		if (target.flags & ts.SymbolFlags.Type) exportedTypes.add(sym.name);
		if (!isTypeOnlyExport(sym) && target.flags & ts.SymbolFlags.Value) valueExports.push(sym.name);
	}
	return { exportedTypes, valueExports: valueExports.sort() };
}

/**
 * Type-checks a proof file placed (virtually) next to `typeFile` together with every unit-owned
 * source. Only diagnostics of the unit's files and of the proof file are reported.
 */
export function compileProof(
	unitSources: string[],
	typeFile: string,
	proofLines: (importPath: string) => string[]
): ProofProgram {
	const proofPath = join(dirname(typeFile), `__harness_type_proof_${process.pid}.ts`);
	const importPath = `./${basename(typeFile).replace(/\.ts$/, '')}`;
	const proofText = proofLines(importPath).join('\n') + '\n';
	const options = compilerOptions(typeFile);
	const program = ts.createProgram(
		[proofPath, ...unitSources],
		options,
		createHost(options, proofPath, proofText)
	);
	const errorsOf = (sf: ts.SourceFile) =>
		[...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)].filter(
			(d) => d.category === ts.DiagnosticCategory.Error
		);
	const sourceErrors: string[] = [];
	for (const file of unitSources) {
		const sf = program.getSourceFile(file);
		if (!sf) sourceErrors.push(`${basename(file)}: source file could not be read.`);
		else sourceErrors.push(...errorsOf(sf).map(describe));
	}
	const proofLineErrors = new Map<number, string[]>();
	const proofSf = program.getSourceFile(proofPath)!;
	for (const d of errorsOf(proofSf)) {
		const line = d.start === undefined ? -1 : proofSf.getLineAndCharacterOfPosition(d.start).line;
		proofLineErrors.set(line, [...(proofLineErrors.get(line) ?? []), describe(d)]);
	}
	const exportsInfo = readExports(program.getTypeChecker(), program.getSourceFile(typeFile));
	return { sourceErrors, proofLineErrors, ...exportsInfo };
}

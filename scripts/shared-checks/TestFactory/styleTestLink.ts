/** The style test reads whole folders, so no import shows which files it covers. */
export const styleTest = 'packages/reports/test/config/shared-primitives/app-style-tokens.test.ts';
const styled = /^packages\/(?:reports|desktop|hub)\/src\/.+\.(?:css|svelte)$/;

export function linkStyleTest(paths: string[], imports: Map<string, string[]>) {
	const own = imports.get(styleTest);
	if (own) imports.set(styleTest, [...own, ...paths.filter((path) => styled.test(path))]);
}

/** Files something really uses. Being scanned for style does not make a file known. */
export function usedFiles(imports: Map<string, string[]>) {
	return new Set([...imports].flatMap(([file, uses]) => (file === styleTest ? [] : uses)));
}

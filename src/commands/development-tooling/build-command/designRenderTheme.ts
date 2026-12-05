// @harness-uid u_kw7hf3onif
import type { DesignProblem, Rendered } from './designSelfCheck.types';

const issue = (artboard: string, problem: string, theme: string): DesignProblem => ({
	artboard,
	theme,
	problem
});

/** Check light/dark polarity on every render and ensure dark does not duplicate light. */
export function themeProblems(made: Rendered[]): DesignProblem[] {
	return [...polarityProblems(made), ...identicalThemeProblems(made)];
}

function polarityProblems(made: Rendered[]): DesignProblem[] {
	return made.flatMap((shot) => {
		if (shot.bgLuma === undefined || shot.imgLuma === undefined) return [];
		if (shot.theme === 'light' && (shot.bgLuma < 128 || shot.imgLuma < 115))
			return [
				issue(
					shot.artboard,
					`${shot.artboard} light render has dark colors (bg ${shot.bgLuma}, img ${shot.imgLuma}): put light tokens on :root and dark overrides under :root[data-theme="dark"].`,
					'light'
				)
			];
		if (shot.theme === 'dark' && shot.bgLuma > 105 && shot.imgLuma > 140)
			return [
				issue(
					shot.artboard,
					`${shot.artboard} dark render is not dark (bg ${shot.bgLuma}, img ${shot.imgLuma}): override colour tokens under :root[data-theme="dark"].`,
					'dark'
				)
			];
		return [];
	});
}

function identicalThemeProblems(made: Rendered[]): DesignProblem[] {
	return made
		.filter(
			(light) =>
				light.theme === 'light' &&
				made.some((d) => d !== light && d.artboard === light.artboard && d.sha256 === light.sha256)
		)
		.map((light) =>
			issue(
				light.artboard,
				'the dark theme renders exactly like the light one: override the colour tokens under :root[data-theme="dark"].',
				'dark'
			)
		);
}

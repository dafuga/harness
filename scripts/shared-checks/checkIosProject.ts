// @harness-uid u_sbz3zzk4fx
import type { IosProjectText } from './checkIosProject.types';

export const iosProject = 'packages/desktop/ios/App/App.xcodeproj/project.pbxproj';

const id = '[0-9A-Za-z]+';
const name = '/\\* [\\w+.-]+\\.swift( in Sources)? \\*/';
/** The only project lines that add or remove a Swift file and set nothing else. */
const listing = [
	`${id} ${name},`,
	`${id} ${name} = \\{isa = PBXBuildFile; fileRef = ${id} ${name}; \\};`,
	`${id} ${name} = \\{isa = PBXFileReference; (fileEncoding = 4; )?` +
		`lastKnownFileType = sourcecode\\.swift; (name = "?[\\w+.-]+"?; )?` +
		`path = "?[\\w+./-]+"?; sourceTree = "<group>"; \\};`
].map((pattern) => new RegExp(`^\\s*${pattern}$`));

/** Every line that does not list a Swift file, in its order. */
const everythingElse = (text: string) =>
	text
		.split('\n')
		.filter((line) => !listing.some((shape) => shape.test(line)))
		.join('\n');

/**
 * Whether the project changed only in which Swift files it lists. Such a change is proven by
 * building the app; signing, entitlement, version and build settings are not, so they stay out,
 * also when they only change places.
 */
export function iosListingOnly(project: IosProjectText): boolean {
	const { before, after } = project;
	if (!before || !after || before === after) return false;
	return everythingElse(before) === everythingElse(after);
}

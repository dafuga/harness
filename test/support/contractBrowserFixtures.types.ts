export interface FixtureSet {
	/** Repository-relative path of a written fixture component. */
	file(name: string): string;
	cleanup(): void;
}

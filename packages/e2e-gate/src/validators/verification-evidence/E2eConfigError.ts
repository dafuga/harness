/** Error thrown when a harness.tester.json file cannot be parsed or fails validation. */
export class E2eConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'E2eConfigError';
	}
}

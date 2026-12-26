// @harness-uid u_d4dff5ohr2
export interface FactoryModuleEntry {
	name: string;
	job: string;
	inputs: readonly string[];
	outputs: readonly string[];
	/** Repository path of the code the app runs. */
	file: string;
}

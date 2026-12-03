// @harness-uid u_bh4pvhenj6
export interface ShadowCommandOptions {
	tasksDir: string;
	units?: string;
	format?: string;
	screenshots?: string;
	/** Exit 1 unless every row of every requested unit is `proven`. */
	requireAll?: boolean;
}

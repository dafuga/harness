/** Reads one file of the project; undefined when it is not there. */
export type ReadFile = (path: string) => string | undefined;

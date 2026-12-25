/** Flags that start something other than a normal run, or change how one is set up. */
export interface UnitFlags {
	bridge?: boolean;
	status?: boolean;
	serve?: boolean;
	dev?: boolean;
	trial?: boolean;
	contexts?: string;
	screenshots?: boolean;
	list?: boolean;
	design?: boolean;
	commit?: string;
	base?: string;
	share?: string;
	full?: boolean;
	only?: string;
	changed?: string[];
}

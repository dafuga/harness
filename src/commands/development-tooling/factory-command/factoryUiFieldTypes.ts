import { z } from 'zod';

const name = z.string().regex(/^[A-Za-z_$][\w$]{0,79}$/);
const leading = "'monitor' | 'dot'";
const handler = '(event: MouseEvent) => void';
const callback =
	/^\((?:[A-Za-z_$][\w$]*\??:\s*(?:string|number|boolean)(?:,\s*[A-Za-z_$][\w$]*\??:\s*(?:string|number|boolean))*)?\)\s*=>\s*(?:void|boolean|string|number)$/;
const field = z.object({
	name,
	type: z
		.string()
		.max(2048)
		.regex(/^[\w$?;: {}[\]]+$/)
		.or(z.string().max(256).regex(callback))
		.or(z.enum([leading, handler])),
	optional: z.boolean()
});
const fields = z.array(field).max(64);
const shape = z.union([
	z.strictObject({ name, fields }),
	z.strictObject({ name, values: z.array(z.string().max(128)).min(1).max(128) })
]);
export const targets = z
	.array(
		z.object({
			path: z.string().min(1),
			blob: z.string().optional(),
			props: fields,
			typeShapes: z.array(shape).max(128).optional(),
			typeImports: z
				.array(z.object({ name, from: z.string().min(1), imported: name.optional() }))
				.optional()
		})
	)
	.max(100);

function members(entries: z.infer<typeof fields>) {
	if (new Set(entries.map((f) => f.name)).size !== entries.length) throw Error();
	return '{' + entries.map((f) => f.name + (f.optional ? '?' : '') + ':' + f.type).join(';') + '}';
}

// No compiler libraries, module lookup or ambient project declarations. Only known operations.
const builtins = `
interface Object {} interface Function {} interface Boolean {} interface RegExp {}
interface CallableFunction {} interface NewableFunction {} interface IArguments {}
interface String {
 readonly [index:number]:string; at(index:number):string|undefined;
 charAt(index:number):string;charCodeAt(index:number):number;codePointAt(index:number):number|undefined;
 toLocaleUpperCase():string;toLocaleLowerCase():string;trimStart():string;trimEnd():string;
 startsWith(value:string,at?:number):boolean;endsWith(value:string,end?:number):boolean;
 substring(start:number,end?:number):string;repeat(count:number):string;
 padStart(length:number,fill?:string):string;padEnd(length:number,fill?:string):string;
 split(separator:string,limit?:number):string[];replace(search:string,value:string):string;
 replaceAll(search:string,value:string):string;indexOf(search:string,start?:number):number;
 lastIndexOf(search:string,start?:number):number;concat(...parts:string[]):string;
 toString():string;valueOf():string;
 readonly length:number; trim():string; toUpperCase():string; toLowerCase():string; includes(value:string):boolean; slice(start:number,end?:number):string}
interface Number {
 valueOf():number; toString(radix?:number):string;toPrecision(digits?:number):string;toExponential(digits?:number):string;
 toFixed(n?:number):string;toLocaleString():string}
interface Array<T> {
 readonly [index:number]:T;readonly length:number;
 at(index:number):T|undefined;includes(value:T,start?:number):boolean;
 indexOf(value:T,start?:number):number;lastIndexOf(value:T,start?:number):number;
 some(fn:(item:T,index:number)=>boolean):boolean;every(fn:(item:T,index:number)=>boolean):boolean;
 findIndex(fn:(item:T,index:number)=>boolean):number;findLast(fn:(item:T,index:number)=>boolean):T|undefined;
 concat(...values:T[][]):T[];toReversed():T[];toString():string;
 reduce<U>(fn:(sum:U,item:T,index:number)=>U,initial:U):U;
 map<U>(fn:(item:T,index:number)=>U):U[];
 filter(fn:(item:T,index:number)=>boolean):T[];
 find(fn:(item:T,index:number)=>boolean):T|undefined;
 join(separator?:string):string; slice(start?:number,end?:number):T[];
}
interface MouseEvent {}
declare function Boolean<T>(value:T):boolean;
declare function $state<T>(value:T):T;
type Snippet=()=>void;
declare function __snippet<T>(body:T):T;
declare function __each<T>(a:T[],fn:(item:T,index:number)=>void):void;
declare function $derived<T>(value:T):T;
`;

function verifySpecial(
	api: z.infer<typeof targets>[number],
	entries: z.infer<typeof fields>,
	owner = ''
) {
	const root = 'packages/hub/src/built/';
	const page =
		api.path === root + 'pages/HubRemindersPage.svelte' &&
		api.blob === 'a207bb9c2863441dbcf0f7d7af84929faed0e49c';
	const button =
		api.path === root + 'components/shared-primitives/NewReminderButton.svelte' &&
		api.blob === '468453e5fc591928f386c53f566493ec53b99517';
	const allowed = new Set<string>();
	if (page) {
		allowed.add('HubRemindersChip.leading');
		allowed.add('.onNewReminder');
		for (const key of ['onDone', 'onOpen', 'onSnooze']) allowed.add('HubRemindersRow.' + key);
	}
	if (button) allowed.add('.onclick');
	for (const field of entries) checkSpecial(allowed, owner, field);
}
function checkSpecial(allowed: Set<string>, owner: string, field: z.infer<typeof fields>[number]) {
	if (field.type !== handler && field.type !== leading) return;
	const key = owner + '.' + field.name;
	if (!allowed.has(key)) throw Error();
	const chip = key === 'HubRemindersChip.leading';
	if (field.optional === chip || field.type !== (chip ? leading : handler)) throw Error();
}
export function fieldContext(api: z.infer<typeof targets>[number]) {
	const shapes = api.typeShapes ?? [];
	verifySpecial(api, api.props);
	for (const shape of shapes) if ('fields' in shape) verifySpecial(api, shape.fields, shape.name);
	if (new Set(shapes.map((s) => s.name)).size !== shapes.length) throw Error();
	const definitions = shapes.map((shape) => {
		const type =
			'fields' in shape
				? members(shape.fields)
				: shape.values.map((s) => JSON.stringify(s)).join('|');
		return 'type ' + shape.name + '=' + type + ';';
	});
	return (
		builtins + definitions.join('\n') + '\ndeclare const __props:' + members(api.props) + ';\n'
	);
}

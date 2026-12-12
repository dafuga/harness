import { z } from 'zod';

const name = z.string().regex(/^[A-Za-z_$][\w$]{0,79}$/);
const field = z.object({
	name,
	type: z
		.string()
		.max(2048)
		.regex(/^[\w$?;: {}[\]]+$/),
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
interface String {readonly length:number; trim():string; toUpperCase():string; toLowerCase():string; includes(value:string):boolean; slice(start:number,end?:number):string}
interface Number {toFixed(n?:number):string;toLocaleString():string}
interface Array<T> {
 readonly [index:number]:T;readonly length:number;
 map<U>(fn:(item:T,index:number)=>U):U[];
 filter(fn:(item:T,index:number)=>boolean):T[];
 find(fn:(item:T,index:number)=>boolean):T|undefined;
 join(separator?:string):string; slice(start?:number,end?:number):T[];
}
type Snippet=()=>void;
declare function __each<T>(a:T[],fn:(item:T,index:number)=>void):void;
declare function $derived<T>(value:T):T;
`;

export function fieldContext(api: z.infer<typeof targets>[number]) {
	const shapes = api.typeShapes ?? [];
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

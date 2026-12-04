// @harness-uid u_g3vyvg3qyz
export interface HtmlNode {
	tag: string;
	attrs: Record<string, string>;
	children: Array<HtmlNode | string>;
}

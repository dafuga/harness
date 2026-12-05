export interface HtmlNode {
	tag: string;
	attrs: Record<string, string>;
	children: Array<HtmlNode | string>;
}

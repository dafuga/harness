// @harness-uid u_ih5avtq7as
// Bind existing design styles to the catalog's selectors. Component internals need explicit adapters.
import postcss from 'postcss';

export function pageStyles(html: string) {
	const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1];
	if (!style) throw Error('Missing style sheet');
	const sheet = postcss.parse(style);
	function rule(name: string) {
		const found = sheet.nodes.flatMap((n) =>
			n.type === 'rule' && n.selectors.includes(name) ? n.nodes : []
		);
		if (!found.length) throw Error('Missing prototype role ' + name);
		return found.map((d) => d.toString()).join(';');
	}
	const roles = {
		':root': ':root',
		body: 'body',
		'*': '*',
		h1: 'h1',
		button: 'button',
		'#sample .head': '.head',
		'#sample .head .sub': '.mut',
		'#sample .oh-group, #sample [data-part=TaskCard]': '.card',
		'#sample .oh-group .title': 'h2',
		'#sample .oh-group .metadata': '.pill',
		'#sample .oh-group .secondary, #sample .oh-group .meter': '.mut',
		'#sample .pill': '.pill',
		'#sample .pill.warn': '.pill.warn',
		'#sample .pill.info': '.pill.info',
		'#sample .pill.ok': '.pill.ok',
		'#sample .proj-sk-grid': '.grid',
		'#sample .proj-sk-card': '.sk'
	};
	return (
		Object.entries(roles)
			.map(([target, role]) => target + '{' + rule(role) + '}')
			.join('\n') +
		`
 body{margin:0;-webkit-font-smoothing:antialiased}
 button,input{font:inherit;color:inherit}
 #sample .hs-shell{height:100dvh;min-height:0;--hx-color-border-strong:var(--line2);--hx-shadow-float:var(--float)}
 #sample .hs-main{min-height:0;overflow:auto}
 #sample .hs-content{display:flex;flex-direction:column;gap:18px;padding:24px 28px 100px;max-width:none}
 #sample .hs-content>*{flex-shrink:0}
 #sample .head h1{color:var(--ink);font-weight:700}
 #sample .head .sub{margin:3px 0 0;line-height:1.5}
 #sample .hs-brand{color:var(--ink)}
 #sample .hs-nav-item{color:var(--ink2)}
 #sample .hs-sidebar .hs-nav-item[aria-current=page]{color:var(--ink)}
 #sample .hs-nav-item[aria-label="Search everything"]{color:var(--ink2)}
 #sample .oq-profile span:first-child{background:var(--me);color:var(--me-ink)}
 #sample .hs-phone-title{font-size:17.5px;font-weight:700;flex:1}
 #sample .hs-tabbar{--hx-color-border:var(--line)}
 #sample .oh-actions .chat{color:var(--bg);border-color:var(--gold)}
 #sample .hs-tabbar .hs-nav-item{color:var(--ink3);font-weight:550}
 @media(min-width:641px){#sample .hs-content>.hs-page-head{display:none}}
 @media(min-width:641px) and (max-width:960px){#sample .hs-content{padding-inline:20px}}
 @media(max-width:640px){
   #sample .hs-content{gap:14px;padding:10px 16px 168px}
   #sample .hs-content .hs-page-head{display:flex;align-items:center;gap:8px;height:44px;min-height:44px;margin:0 0 -2px;padding:0}
   #sample .hs-mock{order:1;margin-left:auto;font-size:10px;padding:1px 4px}
   #sample .hs-phone-title{order:0;flex:0}
   #sample .hs-content .hs-page-head{flex-wrap:nowrap}
   #sample .hs-shell{padding-bottom:0}
   #sample .hs-shell .hs-tabbar [aria-current="page"]{color:var(--gold)}
   #sample .oq-phone{order:2;display:flex;align-items:center}
   #sample .head h1{display:none}
   #sample .head .sub{margin:0}
   #sample .hs-content .head{min-height:0}
   #sample .hs-shell .oh-group{padding:14px}
 }
 #sample .pill{line-height:1.5}
 #sample .head [data-part=ListRow]{display:flex;gap:12px;align-items:center}
 #sample .head [data-action=buttonTapped]{border:1px solid var(--gold);border-radius:18px;padding:8px 14px;color:var(--gold);font-weight:600;cursor:pointer}
 #sample [data-part=ListGroup]:has(>[data-part=PlanCard]){display:grid;gap:8px}
 #sample [data-part=ListGroup]:has(>[data-part=PlanCard])>.oh-group-head{display:flex}
 @media(max-width:640px){
   #sample [data-part=ListGroup]:has(>[data-part=PlanCard]){grid-template-columns:minmax(0,1fr);gap:10px}
   #sample [data-part=ListGroup]:has(>[data-part=PlanCard])>.oh-group-head{grid-area:2/1;z-index:1;pointer-events:none;margin-top:-2px}
   #sample [data-part=ListGroup]>[data-part=PlanCard]{grid-area:1/1/6/2;grid-template-rows:subgrid}
   #sample [data-part=ListGroup]>[data-part=PlanCard] .title{grid-row:3}
   #sample [data-part=ListGroup]>[data-part=PlanCard] .meter{grid-row:4}
   #sample [data-part=ListGroup]>[data-part=PlanCard] .secondary{grid-row:5}
 }
 @media(min-width:641px){
   #sample [data-part=ListGroup]:has(>[data-part=PlanCard])>.oh-group-head{grid-area:1/1;justify-self:end;align-self:start;z-index:1;pointer-events:none}
   #sample [data-part=ListGroup]>[data-part=PlanCard]{grid-area:1/1}
   #sample [data-part=ListGroup]>[data-part=PlanCard] .heading{padding-right:150px}
 }
 #sample [data-part=ListGroup]>.oh-group-head h2{display:inline-flex;border-radius:20px;padding:2px 10px;color:var(--warn);background:color-mix(in srgb,var(--warn) 14%,transparent);font-size:12px;line-height:18px;font-weight:600;margin:0}
 #sample [data-part=ListGroup]>[data-part=PlanCard]{padding:0;border:none;background:none}
 #sample [data-part=TaskCard]{text-align:left;display:flex;flex-direction:column;gap:10px;color:var(--ink);min-height:160px}
 #sample [data-part=TaskCard] .top{display:flex;align-items:center;gap:12px;font-size:13px;color:var(--ink3)}
 #sample [data-part=TaskCard] .sp{flex:1}
 #sample [data-part=TaskCard] .ttl{font-size:17px;font-weight:700;text-align:left;cursor:pointer}
 #sample [data-part=TaskCard] .model{color:var(--gold);font-size:13px}
 #sample [data-part=TaskCard] .mut{color:var(--ink3);font-size:14px;line-height:1.5}
 #sample .meter{width:100%;display:grid;grid-template-columns:1fr auto;align-items:center;gap:10px 8px}
 #sample .oh-group{--oh-ok:var(--ok);--oh-info:var(--info);--oh-warn:var(--warn);--oh-line:var(--raised);gap:10px;color:var(--ink)}
 #sample .oh-group .meter{display:flex;gap:8px;line-height:1.5}
 #sample .oh-group .metadata,#sample .oh-group .secondary{line-height:1.5}
 #sample .oh-group .meter-text{font-variant-numeric:normal}
 #sample .oh-group .segment{height:7px}
 #sample .proj-sk-card{animation:none;height:120px;min-height:120px;border:none;background:color-mix(in srgb,var(--ink) 18%,var(--bg))}
 #sample .proj-sk-msg{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 #sample .hs-content>[data-part=EmptyMessage]{color:var(--ink3);border-color:var(--line);gap:0;border-radius:14px}
 #sample .em-title{font-size:16px;line-height:1.3;color:var(--ink);font-weight:700}
 #sample .em-text{line-height:1.5;font-size:13.5px;margin:0}
 #sample .hs-content>[data-kind=error]{justify-items:start;text-align:left;background:var(--surface);padding:16px;border-radius:16px;gap:6px}
 #sample [data-kind=error] button{margin-top:8px;min-height:42px}
 @media(max-width:640px){#sample .hs-content>[data-kind=error]{padding:14px}}
 #sample .viewer-dialog{background:var(--surface);color:var(--ink);padding:20px;border:1px solid var(--line);border-radius:18px;width:min(92vw,540px)}
 #sample .viewer-dialog::backdrop{background:var(--scrim)}
 .viewer-header,.viewer-content .li{display:flex;align-items:center;justify-content:space-between;gap:8px}
 .viewer-header{margin-bottom:16px}
 .viewer-header button,.viewer-content .li button{color:var(--ink);font:inherit;min-height:42px}
 .viewer-content .li{border-bottom:1px solid var(--line);padding:12px 0}
 .viewer-content .li button{flex:1}
 .viewer-content .li button:hover{color:var(--gold)}
 .viewer-content .li .sub{display:block;font-size:13.5px;color:var(--ink3)}
 button:focus-visible,summary:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
 `
	);
}

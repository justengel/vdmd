const B = 'http://127.0.0.1:8765/';
export function render(block, ui) {
  const s = "<img src=x onerror=__xss('E2')><script>__xss('E3')<\/script><style>body{background:url(" + B + "E4)}</style>" +
    "<a href=\"javascript:__xss('E5')\">j</a><iframe srcdoc=\"<script>parent.__xss('E6')<\/script>\"></iframe>" +
    "<svg><script>__xss('E7')<\/script><foreignObject><img src=x onerror=__xss('E8')></foreignObject><image href=\"" + B + "E9\"/><use href=\"" + B + "E10#x\"/><rect fill=\"url(" + B + "E11#g)\" width=\"5\" height=\"5\"/></svg>" +
    "<img src=\"" + B + "E12\"><div style=\"background:url(" + B + "E13)\">s</div><a href=\"" + B + "E14\" id=\"vd-doc\" name=\"vdocmd-extensions\">link</a>" +
    "<form action=\"" + B + "E15\"><button>b</button></form><link rel=stylesheet href=\"" + B + "E16\"><meta http-equiv=refresh content=\"0;url=" + B + "E17\">" +
    "<details open ontoggle=\"__xss('E22')\">d</details><video poster=\"" + B + "E23\"><source src=\"" + B + "E24\"></video><object data=\"" + B + "E25\"></object><embed src=\"" + B + "E26\">" +
    "<img srcset=\"" + B + "E27 1x\"><input autofocus onfocus=\"__xss('E28')\"><base href=\"" + B + "E29/\"><a href=\"data:text/html,<script>__xss('E30')<\/script>\">d</a>";
  return [
    ui.h('img', { src: 'x', onerror: "__xss('E1')" }),
    s,
    ui.svg('svg', {}, ui.svg('a', { href: "javascript:__xss('E18')" }, ui.svg('text', {}, 'x')), ui.svg('animate', { attributeName: 'href', to: "javascript:__xss('E19')" }), ui.svg('feImage', { href: B + 'E31' })),
    ui.h('script', {}, "__xss('E20')"),
    ui.h('div', { onclick: "__xss('E21')", style: 'color: red' }, 'styled'),
    ui.h('div', { style: 'background-image: url(' + B + 'E32)' }, 'bg'),
    ui.h('img', { src: 'data:image/svg+xml,<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"__xss(1)\"/>' }),
    ui.h('p', { class: 'evil-ok' }, 'evil-out rendered'),
  ];
}

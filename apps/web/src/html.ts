const ALLOWED = new Set(["B", "STRONG", "I", "EM", "U", "S", "BR", "SMALL", "SPAN", "SUB", "SUP"]);
const DROPPED = new Set(["SCRIPT", "STYLE", "TEMPLATE", "IFRAME", "OBJECT", "SVG", "MATH"]);

/** 盤面の設定に書かれた文字の飾りだけを通す。属性はすべて外す */
export function safeHtml(source: string): string {
  const from = new DOMParser().parseFromString(source, "text/html").body;
  const out = document.createElement("div");
  const copy = (node: Node, parent: Node) => {
    for (const child of node.childNodes) {
      if (child instanceof Text) parent.appendChild(document.createTextNode(child.data));
      else if (child instanceof Element && !DROPPED.has(child.tagName.toUpperCase())) {
        copy(child, ALLOWED.has(child.tagName) ? parent.appendChild(document.createElement(child.tagName)) : parent);
      }
    }
  };
  copy(from, out);
  return out.innerHTML;
}

export function plainText(source: string, html: boolean): string {
  if (!html || !source.includes("<")) return source;
  const div = document.createElement("div");
  div.innerHTML = safeHtml(source.replace(/<br\s*\/?>/gi, " "));
  return div.textContent ?? "";
}

const NS = 'http://www.w3.org/2000/svg';

export function node<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  parent?.append(element);
  return element;
}

export function text(
  parent: Element,
  cls: string,
  x: number,
  y: number,
  content: string,
  anchor = 'start',
): SVGTextElement {
  const element = node('text', { class: cls, x, y, 'text-anchor': anchor }, parent);
  element.textContent = content;
  return element;
}

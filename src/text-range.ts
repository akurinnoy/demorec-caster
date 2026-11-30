export function resolveTextRange(element: Element, args: { selector: string; text?: string }): Range {
  const selectionRange = document.createRange();
  if (args.text === undefined) {
    selectionRange.selectNodeContents(element);
    return selectionRange;
  }

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  const visibleRange = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.data.length || !node.parentElement) continue;
    visibleRange.selectNodeContents(node);
    const visibility = getComputedStyle(node.parentElement).visibility;
    if (visibleRange.getClientRects().length > 0 && visibility !== 'hidden' && visibility !== 'collapse') {
      nodes.push(node);
    }
  }
  const content = nodes.map((node) => node.data).join('');
  const start = content.indexOf(args.text);
  if (start === -1) throw new Error(`Text "${args.text}" was not found inside selector "${args.selector}".`);
  if (content.indexOf(args.text, start + 1) !== -1) {
    throw new Error(`Text "${args.text}" occurs more than once inside selector "${args.selector}".`);
  }

  const [from, to] = [start, start + args.text.length].map((offset) => {
    let consumed = 0;
    for (const node of nodes) {
      const end = consumed + node.data.length;
      if (offset <= end) return { node, offset: offset - consumed };
      consumed = end;
    }
    const last = nodes[nodes.length - 1];
    return { node: last, offset: last.data.length };
  });
  selectionRange.setStart(from.node, from.offset);
  selectionRange.setEnd(to.node, to.offset);
  return selectionRange;
}

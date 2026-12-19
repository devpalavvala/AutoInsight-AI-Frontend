// Minimal safe markdown renderer: escapes all raw HTML first, then applies a
// small formatting subset. No scripts, no event handlers, links restricted to
// http(s). Used for assistant/analyst replies.

function renderInline(text: string): string {
  let out = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
  );
  return out;
}

export function renderMarkdown(src: string): string {
  const lines = src.split("\n");
  const html: string[] = [];
  let inList = false;
  const closeList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };
  for (const line of lines) {
    const t = line.trim();
    if (/^[-*•]\s+/.test(t)) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${renderInline(t.replace(/^[-*•]\s+/, ""))}</li>`);
    } else {
      closeList();
      if (/^#{1,4}\s+/.test(t)) html.push(`<h4>${renderInline(t.replace(/^#{1,4}\s+/, ""))}</h4>`);
      else if (t) html.push(`<p>${renderInline(t)}</p>`);
    }
  }
  closeList();
  return html.join("");
}

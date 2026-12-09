function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Private-use characters stand in for escaped & code spans meanwhile. */
const SLOT = "";

function inline(source: string): string {
  const slots: string[] = [];
  const keep = (html: string) => `${SLOT}${slots.push(html) - 1}${SLOT}`;

  let text = source
    // `\*` shows the character itself
    .replace(/\\([^\sA-Za-z0-9])/g, (_, char: string) => keep(escapeHtml(char)))
    .replace(/`([^`\n]+)`/g, (_, code: string) =>
      keep(`<code>${escapeHtml(code)}</code>`),
    );

  text = escapeHtml(text)
    .replace(
      /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
      (_, label: string, url: string) =>
        keep(
          `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`,
        ),
    )
    .replace(
      /(^|[\s(])(https?:\/\/[^\s<]+)/g,
      (_, before: string, url: string) =>
        `${before}${keep(`<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`)}`,
    )
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.+?)__/g, "<u>$1</u>")
    .replace(/\*(?!\s)(.+?)\*/g, "<em>$1</em>")
    .replace(/(^|\W)_(?!\s)(.+?)_(?=\W|$)/g, "$1<em>$2</em>")
    .replace(/~~(.+?)~~/g, "<s>$1</s>")
    .replace(/\|\|(.+?)\|\|/g, '<span class="spoiler">$1</span>');

  return text.replace(
    new RegExp(`${SLOT}(\\d+)${SLOT}`, "g"),
    (_, index: string) => slots[Number(index)] ?? "",
  );
}

/**
 * Renders the markdown Discord supports in components (headings, subtext,
 * quotes, lists, code, emphasis, links, spoilers) to HTML for previews.
 * Everything is escaped first, only these tags are produced.
 */
export function discordMarkdown(source: string): string {
  const html: string[] = [];
  const lines = source.split("\n");
  let list: string[] = [];

  const flushList = () => {
    if (list.length) html.push(`<ul>${list.join("")}</ul>`);
    list = [];
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] as string;

    if (line.startsWith("```")) {
      flushList();
      const code: string[] = [];
      for (
        index++;
        index < lines.length && !lines[index]?.startsWith("```");
        index++
      )
        code.push(lines[index] as string);
      html.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }

    const item = /^\s*[-*] (.*)$/.exec(line);
    if (item && !line.startsWith("-# ")) {
      list.push(`<li>${inline(item[1] as string)}</li>`);
      continue;
    }
    flushList();

    const heading = /^(#{1,3}) (.*)$/.exec(line);
    if (heading) {
      const level = (heading[1] as string).length;
      html.push(`<h${level}>${inline(heading[2] as string)}</h${level}>`);
    } else if (line.startsWith("-# "))
      html.push(`<small>${inline(line.slice(3))}</small>`);
    else if (line.startsWith("> "))
      html.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    else if (line.trim()) html.push(`<p>${inline(line)}</p>`);
    else html.push('<p class="gap"></p>');
  }
  flushList();
  return html.join("");
}

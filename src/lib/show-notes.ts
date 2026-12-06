import { NodeHtmlMarkdown } from "node-html-markdown";
import { artworkUrl, Episode, Podcast } from "../api/endpoints";

/**
 * Rewrites `<https://...>` autolinks as `[url](url)` when true. Off: Tinycast renders autolinks
 * as clickable links (RESEARCH §2, probe results).
 */
const REWRITE_AUTOLINKS = false;

const HAS_TAG = /<[a-z][a-z0-9]*(\s[^>]*)?\/?>|<\/[a-z][a-z0-9]*>/i;
const STRIPPED_ELEMENTS = ["audio", "video", "iframe", "script", "style"];

let converter: NodeHtmlMarkdown | undefined;
const memo = new Map<string, string>();

/**
 * Escape Markdown characters and keep line breaks, for the rare plain-text show notes.
 * Each line becomes its own paragraph: Tinycast ignores hard breaks ("  \n") inside a paragraph.
 */
export function plainTextToMarkdown(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .trim()
    .replace(/([\\`*_{}[\]()#+\-.!<>|~])/g, "\\$1")
    .replace(/\n/g, "\n\n");
}

/**
 * Turn hard line breaks (two or more trailing spaces, as node-html-markdown emits for `<br>`)
 * into paragraph breaks, since Tinycast ignores hard breaks. Fenced code blocks are left alone.
 */
export function hardBreaksToParagraphs(md: string): string {
  return md
    .split(/(```[\s\S]*?```)/)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/[ \t]{2,}\n/g, "\n\n")))
    .join("");
}

/** Remove media/script elements and every `style` and `class` attribute. */
export function sanitizeHtml(html: string): string {
  let out = html;
  for (const tag of STRIPPED_ELEMENTS) {
    out = out.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, "gi"), "");
    out = out.replace(new RegExp(`</?${tag}\\b[^>]*>`, "gi"), "");
  }
  return out.replace(/\s(?:style|class)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}

export function rewriteAutolinks(md: string): string {
  return md.replace(/<(https?:\/\/[^\s<>]+)>/g, "[$1]($1)");
}

/** Collapse blank runs, drop empty links and images without a source. */
export function tidyMarkdown(md: string): string {
  let out = hardBreaksToParagraphs(md)
    .replace(/!\[[^\]]*\]\(\s*\)/g, "")
    .replace(/(^|[^!\\])\[\s*\]\([^)]*\)/g, "$1")
    .replace(/\[\s*\]\(\s*\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (REWRITE_AUTOLINKS) out = rewriteAutolinks(out);
  return out;
}

/** HTML (or plain text) show notes / description to Markdown. Not stored; memoized per run. */
export function toMarkdown(input: string | undefined): string {
  if (!input?.trim()) return "";
  const cached = memo.get(input);
  if (cached !== undefined) return cached;
  let md: string;
  if (!HAS_TAG.test(input)) {
    md = plainTextToMarkdown(input);
  } else {
    converter ??= new NodeHtmlMarkdown();
    md = tidyMarkdown(converter.translate(sanitizeHtml(input)));
  }
  memo.set(input, md);
  return md;
}

/** Escape characters that would turn a title into something other than plain heading text. */
function headingText(text: string): string {
  return text.replace(/([\\`*_[\]<>])/g, "\\$1");
}

export function episodeMarkdown(e: Episode, notesLoading = false): string {
  const parts = [`# ${headingText(e.title || "Untitled episode")}`];
  const notes = toMarkdown(e.showNotes);
  if (notes) parts.push(notes);
  else parts.push(notesLoading ? "_Loading show notes…_" : "_No show notes._");
  const image = e.image || (e.podcastUuid ? artworkUrl(e.podcastUuid, 960) : "");
  if (image) parts.push(`![](${image})`);
  return parts.join("\n\n");
}

export function podcastMarkdown(p: Podcast): string {
  const parts = [`# ${headingText(p.title || "Untitled podcast")}`];
  const body = p.descriptionHtml ? toMarkdown(p.descriptionHtml) : plainTextToMarkdown(p.description || "");
  if (body) parts.push(body);
  return parts.join("\n\n");
}

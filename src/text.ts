/** The words in OSL's Markdown, as a respondent reads them. */

const TARGET = String.raw`\((?:[^()]|\([^()]*\))*\)`;
const IMAGE = new RegExp(String.raw`!\[[^\]]*\]` + TARGET, 'g');
const LINK = new RegExp(String.raw`\[([^\]]*)\]` + TARGET, 'g');

const strip = (markdown: string): string =>
  markdown
    .replace(IMAGE, ' ')
    .replace(LINK, '$1')
    .replace(/<\/?(?:u|span)\b[^>]*>/gi, '')
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/(^|[^\w*])([*_])(?=\S)([\s\S]*?\S)\2(?![\w*])/g, '$1$3')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^[ \t]{0,3}(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d+[.)][ \t]+)/gm, '')
    .replace(/<br\b[^>]*>/gi, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** An escaped character (`\*`) is itself, wherever it stands. */
export function visibleText(markdown: string): string {
  if (!markdown.includes('\\')) return strip(markdown);
  // Set aside under a character of the private use area, so the rest of the Markdown is read without them.
  const held: string[] = [];
  const hold = (character: string) => `\uE000${held.push(character) - 1}\uE000`;
  const safe = markdown
    .replaceAll('\uE000', '')
    .replace(/\\([!-/:-@[-`{-~])/g, (_, character: string) => hold(character));
  return strip(safe).replace(/\uE000(\d+)\uE000/g, (_, index: string) => held[Number(index)]!);
}

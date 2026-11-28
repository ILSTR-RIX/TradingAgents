// Copyright 2026 Tauric Research
// SPDX-License-Identifier: Apache-2.0
/** An answer as the page shows it: Markdown made safe, citations numbered, and the sources listed under it. */
import { Marked } from "marked";
import { numberCitations, type Source, sourceLine } from "../src/contracts/index.js";

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Raw HTML is shown as text, images as their alt text, and only http(s) and mailto links are kept. */
const markdown = new Marked({
  gfm: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
    image: ({ text }) => escapeHtml(text),
    link({ href, tokens }) {
      const text = this.parser.parseInline(tokens);
      if (!/^(https?:|mailto:)/i.test(href)) return text;
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
  },
});

export function answerHtml(answer: string, sources: readonly Source[]): string {
  const body = markdown.parse(numberCitations(answer, sources).trim(), { async: false });
  const list = sources.map((source) => `<li>${escapeHtml(sourceLine(source))}</li>`).join("");
  return list ? `${body}<h4>Sumber</h4><ul class="sources">${list}</ul>` : body;
}

import hljs from "highlight.js";
import { Renderer, marked } from "marked";

const githubBlob =
  "https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/blob";

function rewriteLink(token, page = "") {
  if (token.type !== "link") return;
  token.href = token.href
    .replace(/^#/, `${page}#`)
    .replace(/^(?:\.\/|docs\/)?(\w+)\.md/, "./$1.html")
    .replace("../README.md#quick-start", "./")
    .replace("../CONTRIBUTING.md", `${githubBlob}/main/CONTRIBUTING.md`)
    .replace(/^package\.json$/, `${githubBlob}/main/package.json`);
}

function headingId(text) {
  return text
    .toLowerCase()
    .replace(/[^\w -]/g, "")
    .replaceAll(" ", "-");
}

function renderCode({ text, lang }) {
  const code = hljs.highlight(text, { language: lang }).value;
  return `<div class="snippet">
    <div class="code-bar"><span>${lang}</span><button type="button">Copy</button></div>
    <pre><code>${code}</code></pre>
  </div>`;
}

export function renderReference({ source, id, title }) {
  const tokens = marked.lexer(source);
  const example = tokens.find((token) => token.type === "code");
  const intro = tokens.find((token) => token.type === "paragraph");
  const links = new Map();
  if (intro) {
    marked.walkTokens([intro], (token) => {
      if (token.type !== "link") return;
      const target = token.href.match(/^(?:\.\/)?(\w+)\.md(?:#|$)/);
      if (target) links.set(target[1], token.title || links.get(target[1]));
      rewriteLink(token, `./${id}.html`);
    });
  }

  const sections = new Map();
  const references = new Set();
  let heading = title;

  for (const token of tokens) {
    if (token.type === "heading" && token.depth > 1) heading = token.text;
    if (token.type !== "table") continue;

    marked.walkTokens([token], (item) => {
      if (item.type === "link") {
        const target = item.href.match(/^(?:\.\/)?(\w+)\.md#(.+)$/);
        if (target) references.add(`${target[1]}#${target[2]}`);
      }
      rewriteLink(item, `./${id}.html`);
    });
    const key = `${id}#${headingId(heading)}`;
    const section = sections.get(key) ?? {
      title: marked.parseInline(heading),
      html: "",
    };
    section.html += marked.parser([token]);
    sections.set(key, section);
  }

  return {
    summary: intro ? marked.parser([intro]) : "",
    example: example && renderCode(example),
    links,
    sections,
    references,
  };
}

export function renderMarkdown(source) {
  const renderer = new Renderer();
  const outline = [];

  renderer.heading = function ({ depth, text, tokens }) {
    const id = headingId(text);
    const label = this.parser.parseInline(tokens);
    if (depth === 1) return `<h1 id="${id}">${label}</h1>`;

    const link = `<a href="#${id}">${label}</a>`;
    outline.push(`<div class="level-${depth}">${link}</div>`);
    return `<h${depth} id="${id}">${link}</h${depth}>`;
  };

  renderer.code = renderCode;

  const article = marked.parse(source, { renderer, walkTokens: rewriteLink });

  return {
    article,
    outline: outline.length ? `<h2>On this page</h2>${outline.join("")}` : "",
  };
}

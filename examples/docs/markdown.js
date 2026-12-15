import hljs from "highlight.js";
import { Renderer, marked } from "marked";

const githubBlob =
  "https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/blob";

export function renderMarkdown(source) {
  const renderer = new Renderer();
  const outline = [];

  renderer.heading = function ({ depth, text, tokens }) {
    const id = text
      .toLowerCase()
      .replace(/[^\w -]/g, "")
      .replaceAll(" ", "-");
    const label = this.parser.parseInline(tokens);
    if (depth === 1) return `<h1 id="${id}">${label}</h1>`;

    const link = `<a href="#${id}">${label}</a>`;
    outline.push(`<div class="level-${depth}">${link}</div>`);
    return `<h${depth} id="${id}">${link}</h${depth}>`;
  };

  renderer.code = ({ text, lang }) => {
    const code = hljs.highlight(text, { language: lang }).value;
    return `<div class="snippet">
      <div class="code-bar"><span>${lang}</span><button type="button">Copy</button></div>
      <pre><code>${code}</code></pre>
    </div>`;
  };

  const article = marked.parse(source, {
    renderer,
    walkTokens(token) {
      if (token.type !== "link") return;
      token.href = token.href
        .replace(/^(?:docs\/)?(\w+)\.md/, "./$1.html")
        .replace("../README.md#quick-start", "./")
        .replace("../CONTRIBUTING.md", `${githubBlob}/main/CONTRIBUTING.md`)
        .replace(/^package\.json$/, `${githubBlob}/main/package.json`);
    },
  });

  return {
    article,
    outline: outline.length ? `<h2>On this page</h2>${outline.join("")}` : "",
  };
}

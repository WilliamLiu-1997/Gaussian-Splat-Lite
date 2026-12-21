const menu = document.querySelector("#menu");
const search = document.querySelector(".search input");
const pages = document.querySelector("#pages");
const main = document.querySelector("main");

menu.addEventListener("click", () => {
  menu.setAttribute(
    "aria-expanded",
    String(menu.getAttribute("aria-expanded") !== "true"),
  );
});

pages
  .querySelector('[aria-current="page"]')
  .scrollIntoView({ block: "nearest" });

search.addEventListener("input", () => {
  const query = search.value.trim().toLowerCase();
  for (const group of pages.children) {
    const showGroup = group
      .querySelector("h2")
      .textContent.toLowerCase()
      .includes(query);
    for (const link of group.querySelectorAll("a")) {
      link.hidden =
        !showGroup &&
        !link.textContent.toLowerCase().includes(query) &&
        !link.dataset.keywords.includes(query);
    }
    group.hidden = !group.querySelector("a:not([hidden])");
  }
  document.querySelector("#empty").hidden = !!pages.querySelector(
    "section:not([hidden])",
  );
});

for (const table of document.querySelectorAll("article table")) {
  const headers = table.tHead.rows[0].cells;
  for (const row of table.tBodies[0].rows) {
    for (const cell of row.cells) {
      const label = headers[cell.cellIndex].textContent;
      if (cell.cellIndex && label !== "Description") cell.dataset.label = label;
    }
  }
}

for (const button of document.querySelectorAll(".code-bar button")) {
  button.addEventListener("click", async () => {
    const code = button.closest(".snippet").querySelector("code");
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Copy failed";
    }
    setTimeout(() => {
      button.textContent = "Copy";
    }, 1500);
  });
}

const sections = [...document.querySelectorAll("#outline a")].map((link) => ({
  link,
  heading: document.getElementById(link.hash.slice(1)),
}));

let current;

function updateOutline() {
  const top = main.getBoundingClientRect().top + 48;
  const atEnd = main.scrollHeight - main.scrollTop - main.clientHeight < 1;
  const active = atEnd
    ? sections.at(-1)
    : sections.findLast(
        ({ heading }) => heading.getBoundingClientRect().top <= top,
      );
  if (active === current) return;

  current?.link.removeAttribute("aria-current");
  active?.link.setAttribute("aria-current", "location");
  current = active;
}

sections
  .find(({ link }) => link.hash === location.hash)
  ?.heading.scrollIntoView();
main.addEventListener("scroll", updateOutline);
updateOutline();

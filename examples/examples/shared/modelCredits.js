function creditLink(name, url) {
  return `<a href="${url}" target="_blank" rel="noreferrer">${name}</a>`;
}

export function showModelCredits(...models) {
  const statusbar = document.querySelector(".statusbar");
  let credits = statusbar.querySelector(".scene-credits");
  if (!credits) {
    credits = document.createElement("div");
    credits.className = "scene-credits";
    statusbar.append(credits);
  }

  const originals = models.map((model) => {
    const title = creditLink(model.title, model.source);
    const author = creditLink(model.author, model.authorUrl);
    return `<span>${title} by ${author}</span>`;
  });
  const trainer = creditLink(
    "William Liu",
    "https://www.linkedin.com/in/yuzhi-liu-613aa6206",
  );
  credits.innerHTML = `${originals.join(" · ")} · <span>3DGS trained by ${trainer}</span>`;
}

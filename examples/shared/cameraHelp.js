const markup = `
<button class="corner-button camera-help-toggle" type="button" popovertarget="camera-help" aria-label="Camera controls" title="Camera controls" hidden>
  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <circle cx="10" cy="5" r="1.4" />
    <path d="M9 8h2v8H9z" />
  </svg>
</button>
<section id="camera-help" popover aria-label="Camera controls">
  <svg width="0" height="0" aria-hidden="true" style="position: absolute">
    <defs>
      <g id="help-mouse" fill="none">
        <rect x="1" y="1" width="16" height="24" rx="8" stroke="currentColor" stroke-opacity=".65" stroke-width="1.5"/>
        <path d="M9 1v8M1 9h16" stroke="currentColor" stroke-opacity=".4" stroke-width="1.25"/>
      </g>
      <g id="help-scroll" transform="translate(16)">
        <rect x="7.5" y="3.5" width="3" height="6" rx="1.5"/><use href="#help-mouse"/>
      </g>
      <path id="help-drag" d="M6 1v10M1 6h10M4 3l2-2 2 2M4 9l2 2 2-2M3 4 1 6l2 2M9 4l2 2-2 2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      <g id="help-touch">
        <circle r="4" fill="none" stroke="currentColor"/>
        <circle r="2" fill="currentColor"/>
      </g>
      <g id="help-left" transform="translate(16)"><path d="M1 9a8 8 0 0 1 8-8v8Z"/><use href="#help-mouse"/></g>
      <g id="help-left-drag">
        <use href="#help-drag" x="1" y="7"/><use href="#help-left"/>
      </g>
      <g id="help-one-finger">
        <use href="#help-drag" x="1" y="7"/><use href="#help-touch" x="24" y="13"/>
      </g>
      <g id="help-two-finger">
        <use href="#help-drag" x="1" y="7"/><use href="#help-touch" x="20" y="16"/><use href="#help-touch" x="28" y="10"/>
      </g>
      <g id="help-pinch">
        <use href="#help-touch" x="11" y="17"/><use href="#help-touch" x="23" y="9"/><path d="m9 20-5 4m0-4v4h4m18-18 5-4m0 4V2h-4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    </defs>
  </svg>
  <section aria-labelledby="camera-controls-title">
    <h2 id="camera-controls-title"><span class="orbit-help">Orbit</span><span class="fly-help">Fly</span></h2>
    <dl>
      <div>
        <dt><span class="orbit-help">Orbit</span><span class="fly-help">Look around</span></dt>
        <dd>
          <svg class="mouse-help" viewBox="0 0 34 26" role="img" aria-label="Left drag">
            <title>Left drag</title>
            <use href="#help-left-drag"/>
          </svg>
          <svg class="touch-help" viewBox="0 0 34 26" role="img" aria-label="One-finger drag">
            <title>One-finger drag</title>
            <use href="#help-one-finger"/>
          </svg>
        </dd>
      </div>
      <div>
        <dt>Pan</dt>
        <dd>
          <svg class="mouse-help" viewBox="0 0 34 26" role="img" aria-label="Right drag">
            <title>Right drag</title>
            <use href="#help-drag" x="1" y="7"/><g transform="translate(16)"><path d="M17 9a8 8 0 0 0-8-8v8Z"/><use href="#help-mouse"/></g>
          </svg>
          <svg class="touch-help" viewBox="0 0 34 26" role="img" aria-label="Two-finger drag">
            <title>Two-finger drag</title>
            <use href="#help-two-finger"/>
          </svg>
        </dd>
      </div>
      <div>
        <dt>Zoom<span class="fly-help mouse-help"> (unlocked)</span></dt>
        <dd>
          <svg class="mouse-help" viewBox="0 0 34 26" role="img" aria-label="Scroll">
            <title>Scroll</title>
            <use href="#help-scroll"/>
          </svg>
          <svg class="touch-help" viewBox="0 0 34 26" role="img" aria-label="Pinch">
            <title>Pinch</title>
            <use href="#help-pinch"/>
          </svg>
        </dd>
      </div>
      <div class="fly-help mouse-help">
        <dt>Forward / back (mouse locked)</dt>
        <dd><svg viewBox="0 0 34 26" role="img" aria-label="Scroll"><title>Scroll</title><use href="#help-scroll"/></svg></dd>
      </div>
      <div class="fly-help mouse-help"><dt>Move</dt><dd><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></dd></div>
      <div class="fly-help mouse-help"><dt>Up / down</dt><dd><kbd>E</kbd> / <kbd>Q</kbd></dd></div>
      <div class="fly-help mouse-help"><dt>Fast / slow</dt><dd><kbd>Shift</kbd> / <kbd>Ctrl</kbd></dd></div>
      <div class="fly-help mouse-help"><dt>Release mouse</dt><dd><kbd>Esc</kbd></dd></div>
    </dl>
  </section>
</section>
`;

export function createCameraHelp(parent, example) {
  parent.insertAdjacentHTML("afterbegin", markup);
  const button = parent.querySelector(".camera-help-toggle");
  const panel = button.popoverTargetElement;

  if (example) {
    panel.insertAdjacentHTML(
      "afterbegin",
      `<section class="example-info" aria-labelledby="example-info-title">
        <h2 id="example-info-title"></h2>
        <p></p>
      </section>`,
    );
    panel.querySelector("#example-info-title").textContent = example.title;
    panel.querySelector(".example-info p").textContent = example.info;
    panel.setAttribute("aria-label", "Example help");
    button.setAttribute("aria-label", "Example help");
    button.title = "Example help";
  }

  return { button, panel };
}

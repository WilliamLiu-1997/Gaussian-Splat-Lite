/** Advance solar time independently of flight, clouds and wind. */
export function createDayCycle(sky) {
  const time = document.querySelector("#time-of-day");
  const speed = document.querySelector("#time-speed");
  const clock = document.querySelector('output[for="time-of-day"]');
  const rate = document.querySelector('output[for="time-speed"]');
  let hours, hoursPerSecond, displayed;
  const pad = (n) => String(n).padStart(2, "0");

  function update(dt) {
    if (dt) {
      if (!hoursPerSecond || time.matches(":active")) return;
      hours = (hours + dt * hoursPerSecond) % 24;
    }
    sky.setTime(hours);

    const minutes = Math.floor(hours * 60);
    if (minutes === displayed) return;
    displayed = minutes;
    const label = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    time.valueAsNumber = hours;
    time.setAttribute("aria-valuetext", label);
    clock.value = label;
  }

  function seek() {
    hours = time.valueAsNumber;
    update(0);
  }

  function setSpeed() {
    hoursPerSecond = speed.valueAsNumber / 60;
    rate.value = hoursPerSecond ? `${speed.value} min/s` : "Paused";
    speed.setAttribute("aria-valuetext", rate.value);
  }

  function reset() {
    time.value = time.defaultValue;
    speed.value = speed.defaultValue;
    setSpeed();
    seek();
  }

  time.addEventListener("input", seek);
  speed.addEventListener("input", setSpeed);
  reset();
  return { update, reset };
}

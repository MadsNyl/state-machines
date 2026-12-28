// The machine in the page: choosing what happens moves the drawing, the code
// and the app together. Without this, all of it is still there to read.
const play = document.querySelector(".play")
const find = (selector) => play.querySelector(selector)
const all = (selector) => [...play.querySelectorAll(selector)]
const ways = JSON.parse(find("script").textContent)
const still = matchMedia("(prefers-reduced-motion: reduce)")
const dot = find("circle")

const enter = (state) => {
  for (const box of all(".box")) box.classList.toggle("on", box.dataset.state === state)
  for (const code of all("[data-code]")) code.classList.toggle("on", code.dataset.code === state)
  for (const lit of all(".way.on, .row.on")) lit.classList.remove("on")
  const created = state === "recipeCreated"
  find(".form").hidden = created
  find(".made").hidden = !created
  if (state === "emptyForm") find(".input").textContent = ""
  // A button works when its event means something here.
  for (const button of all("[data-event]")) {
    const i = ways.findIndex((way) => way.from === state && way.event === button.dataset.event)
    button.disabled = i === -1
    button.onclick = () => go(ways[i], i)
  }
  find('[data-event="ChefCreates"]').textContent = state === "creating" ? "Creating …" : "Create recipe"
  find(".choices").replaceChildren(
    ...ways.flatMap((way, i) => {
      if (way.from !== state) return []
      const button = document.createElement("button")
      button.className = way.kind
      button.textContent = way.title
      button.onclick = () => go(way, i)
      return [button]
    }),
  )
}

const go = (way, i) => {
  const focused = find(".choices").contains(document.activeElement)
  for (const button of all("button")) button.disabled = true
  const line = find(`[data-way="${i}"]`)
  line.classList.add("on")
  all(`[data-code="${way.from}"] .row`)
    .slice(way.lines[0], way.lines[1] + 1)
    .forEach((row) => row.classList.add("on"))
  if (way.event === "ChefWrites") find(".input").textContent = "Fish soup"
  find(".toast").classList.toggle("on", way.action === "TellChef")

  const path = line.querySelector(".line")
  const length = path.getTotalLength()
  const time = 1100
  const start = performance.now()
  const frame = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / time))
    const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2
    const point = path.getPointAtLength(length * (still.matches ? 1 : eased))
    dot.setAttribute("cx", point.x)
    dot.setAttribute("cy", point.y)
    dot.removeAttribute("hidden")
    if (t < 1) return requestAnimationFrame(frame)
    dot.setAttribute("hidden", "")
    enter(way.to)
    if (focused) find(".choices button").focus({ preventScroll: true })
  }
  requestAnimationFrame(frame)
}

play.classList.add("playing")
enter(ways[0].from)

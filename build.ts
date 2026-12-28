import Elk from "elkjs/lib/elk.bundled.js"
import { marked, type Token, type Tokens } from "marked"

// content.md → dist/index.html, with each `<!-- figure: name -->` drawing the
// list, table or code below it.

const kinds: Record<string, ReadonlyArray<string>> = {
  state: [
    "State",
    "emptyForm",
    "writingRecipe",
    "waitingForImage",
    "creating",
    "recipeCreated",
    "couldNotCreate",
    "uploadingImage",
    "imageUploaded",
  ],
  event: ["Event", "ChefWrites", "ChefCreates", "ChefStartsAnother"],
  action: ["Action", "CreateRecipe", "OpenRecipe", "OpenForm", "TellChef"],
  result: ["Result", "CreateSucceeded", "CreateFailed", "UploadSucceeded"],
}
const kindOf = (name: string) =>
  Object.keys(kinds).find((kind) => kinds[kind]!.includes(name)) ?? null

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
const humanize = (name: string) => {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}
const inline = (text: string) => marked.parseInline(text) as string

// A name as a figure: a box for a state, a pill for the rest.
const figure = (name: string) => `<span class="${kindOf(name)}">${humanize(name)}</span>`
const names = (text: string) => [...text.matchAll(/`([^`]+)`/g)].map(([, name]) => name!)

// Names in code have the colour of their kind. Only quoted ones and keys, so
// a word like `publishing` in other code is left alone.
const code = (text: string) =>
  escape(text).replace(/(&quot;)(\w+)(&quot;)|(\w+)(?=: )/g, (all, open, quoted, close, key) => {
    const name = quoted ?? key
    const kind = kindOf(name)
    return kind === null ? all : `${open ?? ""}<span class="${kind}-name">${name}</span>${close ?? ""}`
  })

const rowsOf = (token: Token) => {
  const { header, rows } = token as Tokens.Table
  return [header, ...rows].map((row) => row.map(({ text }) => text))
}
const itemsOf = (token: Token) => (token as Tokens.List).items
const pair = (text: string) => {
  const at = text.indexOf(": ")
  return [text.slice(0, at), text.slice(at + 2)] as const
}

/* The machine in the code */

interface Way {
  readonly from: string
  readonly event: string
  readonly action: string | null
  readonly to: string
  // The lines in the state's code.
  readonly lines: readonly [number, number]
}

const readMachine = (text: string) => {
  const states: Array<{ id: string; code: Array<string> }> = []
  const ways: Array<Way> = []
  for (const line of text.split("\n")) {
    const state = /^(\w+): \{$/.exec(line)
    if (state !== null) states.push({ id: state[1]!, code: [] })
    states.at(-1)!.code.push(line)
  }
  for (const { id, code: lines } of states) {
    lines.forEach((line, start) => {
      const event = /^ {4}(\w+): /.exec(line)?.[1]
      if (event === undefined) return
      const end = line.endsWith("{") ? lines.indexOf("    },", start) : start
      const handler = lines.slice(start, end + 1).join("\n")
      const to = /target: "(\w+)"/.exec(handler)![1]!
      ways.push({ from: id, event, action: /type: "(\w+)"/.exec(handler)?.[1] ?? null, to, lines: [start, end] })
    })
  }
  for (const { from, to } of ways)
    if (!states.some(({ id }) => id === to)) throw new Error(`${from}: there is no “${to}”`)
  return { states, ways }
}

const draw = async ({ states, ways }: ReturnType<typeof readMachine>) => {
  const width = (text: string) => text.length * 7.6 + 16
  const graph = await new Elk().layout({
    id: "machine",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "48",
      "elk.spacing.edgeNode": "30",
      "elk.spacing.edgeEdge": "26",
      "elk.layered.spacing.nodeNodeBetweenLayers": "22",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.cycleBreaking.strategy": "MODEL_ORDER",
    },
    children: states.map(({ id }) => ({ id, width: width(humanize(id)) + 28, height: 52 })),
    edges: ways.map(({ from, to, event, action }, i) => ({
      id: String(i),
      sources: [from],
      targets: [to],
      labels: [
        {
          text: event,
          layoutOptions: { "elk.edgeLabels.inline": "true" },
          width: Math.max(width(humanize(event)), action === null ? 0 : width(`→ ${humanize(action)}`)),
          height: action === null ? 22 : 44,
        },
      ],
    })),
  })
  const rounded = (points: ReadonlyArray<{ x: number; y: number }>) => {
    let d = `M${points[0]!.x} ${points[0]!.y}`
    for (let i = 1; i < points.length - 1; i++) {
      const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!]
      const [ab, bc] = [Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - b.x, c.y - b.y)]
      const r = Math.min(12, ab / 2, bc / 2)
      const near = (to: typeof a, length: number) =>
        `${b.x + ((to.x - b.x) * r) / length} ${b.y + ((to.y - b.y) * r) / length}`
      d += `L${near(a, ab)}Q${b.x} ${b.y} ${near(c, bc)}`
    }
    return `${d}L${points.at(-1)!.x} ${points.at(-1)!.y}`
  }
  const lines = graph.edges!.map((edge, i) => {
    const { event, action } = ways[i]!
    const { startPoint, bendPoints = [], endPoint } = edge.sections![0]!
    const points = [startPoint, ...bendPoints, endPoint]
    const [before, end] = points.slice(-2) as [typeof startPoint, typeof startPoint]
    const angle = (Math.atan2(end.y - before.y, end.x - before.x) * 180) / Math.PI
    const { x, y, width: w, height } = edge.labels![0]! as Required<{ x: number; y: number; width: number; height: number }>
    const text = (words: string, kind: string, top: number) =>
      `<text class="${kind}-text" x="${x + w / 2}" y="${top}">${words}</text>`
    return `<g class="way" data-way="${i}"><path class="line" d="${rounded(points)}"/><path d="M-8 -5L0 0L-8 5" transform="translate(${end.x} ${end.y}) rotate(${angle})"/><rect x="${x}" y="${y}" width="${w}" height="${height}"/>${text(humanize(event), kindOf(event)!, y + 16)}${action === null ? "" : text(`→ ${humanize(action)}`, "action", y + 37)}</g>`
  })
  const boxes = graph.children!.map(
    ({ id, x, y, width: w, height }) =>
      `<g class="box" data-state="${id}"><rect x="${x}" y="${y}" width="${w}" height="${height}" rx="12"/><text x="${x! + w! / 2}" y="${y! + height! / 2 + 5}">${humanize(id)}</text></g>`,
  )
  return `<svg viewBox="-4 -4 ${graph.width! + 8} ${graph.height! + 8}" style="min-width:${Math.round(graph.width! * 0.8)}px" role="img" aria-label="The machine, drawn from the code">${lines.join("")}${boxes.join("")}<circle r="7" hidden/></svg>`
}

/* The figures */

const figures: Record<string, (token: Token) => string | Promise<string>> = {
  split: (token) => {
    const [item] = itemsOf(token)
    const [title, file] = pair(item!.text.split("\n")[0]!)
    const views = itemsOf(item!.tokens.find(({ type }) => type === "list")!).map(({ text }) => pair(text))
    const art = [
      `<svg viewBox="0 0 120 56"><rect x="2" y="16" width="34" height="24" rx="7"/><path d="M36 28h40m-7-5 7 5-7 5"/><rect x="78" y="16" width="40" height="24" rx="7"/></svg>`,
      `<svg viewBox="0 0 120 56"><rect x="6" y="6" width="72" height="44" rx="6"/><path d="M6 16h72M16 27h40M16 36h26"/><rect x="92" y="6" width="24" height="44" rx="6"/><path d="M101 44h6"/></svg>`,
      `<svg viewBox="0 0 120 56"><path d="M22 14l5 5 9-10M46 14h52M22 31l5 5 9-10M46 31h40M22 48l5 5 9-10M46 48h46"/></svg>`,
    ]
    return `<div class="split"><div class="source"><span>${title}</span>${inline(file)}</div>
<svg class="branches" viewBox="0 0 900 90" preserveAspectRatio="none"><path d="M450 0V30Q450 45 435 45H165Q150 45 150 60V90M450 0V90M450 30Q450 45 465 45H735Q750 45 750 60V90"/></svg>
<div class="views">${views.map(([name, what], i) => `<div>${art[i]}<span>${name}</span><small>${what}</small></div>`).join("")}</div></div>`
  },

  stack: (token) =>
    `<ol class="stack">${rowsOf(token)
      .slice(1)
      .map(([layer, tools, job]) => `<li><span>${layer}</span><span>${tools}</span><small>${job}</small></li>`)
      .join("")}</ol>`,

  path: (token) =>
    `<ol class="path">${rowsOf(token)
      .slice(1)
      .map(([name, says]) => `<li>${figure(names(name!)[0]!)}<em>${says}</em></li>`)
      .join("")}</ol>`,

  play: async (token) => {
    const machine = readMachine((token as Tokens.Code).text)
    const listing = machine.states
      .map(
        ({ id, code: lines }) =>
          `<pre data-code="${id}"><code>${lines.map((line) => `<span class="row">${code(line) || " "}</span>`).join("")}</code></pre>`,
      )
      .join("")
    return `<div class="play">
<div class="drawing"><div class="scroll">${await draw(machine)}</div></div>
<div class="choices" role="group" aria-label="What happens"></div>
<div class="pair"><div class="listing"><small>Code</small>${listing}</div>
<div class="app"><small>App</small><div class="screen"><div class="form"><div class="field"><span>Title</span><div class="input"></div></div><div class="buttons"><button class="button publish" data-event="ChefCreates">Create recipe</button></div></div><div class="made" hidden><svg viewBox="0 0 120 64"><path d="M16 30h88c0 18-14 28-30 28H46C30 58 16 48 16 30ZM44 20c-5-6 5-8 0-14M60 20c-5-6 5-8 0-14M76 20c-5-6 5-8 0-14"/></svg><span>Fish soup</span><button class="button" data-event="ChefStartsAnother">New recipe</button></div><div class="toast" role="status">Couldn’t create the recipe<small>Try again in a moment.</small></div></div></div></div>
<script type="application/json">${JSON.stringify(
      machine.ways.map((way) => ({ ...way, title: humanize(way.event), kind: kindOf(way.event) })),
    )}</script></div>`
  },

  loop: (token) => {
    const [head, ...rows] = rowsOf(token)
    const get = (row: string, side: number) => rows.find(([name]) => name === row)![side]!
    const side = (i: number) =>
      `<div class="side"><small>${head![i]}</small><h3>${get("Job", i)}</h3><p>${get("How", i)}</p><p class="never">Never ${get("Never", i).toLowerCase()}</p></div>`
    const arrow = (i: number, back: boolean) =>
      `<div class="${back ? "back" : "on"}">${figure(names(get("Sends", i))[0]!)}<svg viewBox="0 0 160 14" ><path d="${back ? "M158 7H2m8-5-8 5 8 5" : "M2 7h156m-8-5 8 5-8 5"}"/></svg></div>`
    return `<div class="loop">${side(1)}<div class="between">${arrow(1, false)}${arrow(2, true)}</div>${side(2)}</div>`
  },

  lanes: (token) => {
    const [head, ...rows] = rowsOf(token)
    const cell = (text: string) => (names(text).length > 0 ? names(text).map(figure).join("") : text)
    return `<div class="scroll"><table class="lanes"><thead><tr>${head!.map((text) => `<th scope="col">${cell(text)}</th>`).join("")}</tr></thead><tbody>${rows
      .map(([name, ...cells]) => `<tr><th scope="row">${name}</th>${cells.map((text) => `<td>${cell(text)}</td>`).join("")}</tr>`)
      .join("")}</tbody></table></div>`
  },

  buttons: (token) =>
    `<ul class="asked">${rowsOf(token)
      .slice(1)
      .map(
        ([state, works, label]) =>
          `<li>${figure(names(state!)[0]!)}<span class="button publish${works === "Yes" ? "" : " off"}">${label}</span></li>`,
      )
      .join("")}</ul>`,

  rules: (token) =>
    `<ul class="rules">${itemsOf(token)
      .map(({ text }) => `<li><svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="13"/><path d="M8.5 14.5l4 4 7.5-9"/></svg>${text}</li>`)
      .join("")}</ul>`,

  steps: (token) =>
    `<ol class="steps">${itemsOf(token)
      .map(({ text }) => {
        const [what, where] = pair(text)
        return `<li><span>${what}</span><small>${inline(where)}</small></li>`
      })
      .join("")}</ol>`,
}

/* The page */

marked.use({
  renderer: {
    code: ({ text }) => `<pre class="code"><code>${code(text)}</code></pre>`,
    codespan: ({ text }) => {
      const kind = kindOf(text)
      return `<code${kind === null ? "" : ` class="${kind}-name"`}>${escape(text)}</code>`
    },
  },
})

const here = import.meta.dir
const source = await Bun.file(`${here}/content.md`).text()
const [, front, body] = /^---\n([\s\S]+?)\n---\n([\s\S]+)$/.exec(source)!
const meta = Object.fromEntries(front!.split("\n").map(pair))

let html = ""
let next: string | null = null
for (const token of marked.lexer(body!)) {
  if (token.type === "space") continue
  const name = token.type === "html" ? /figure: (\w+)/.exec(token.raw)?.[1] : undefined
  if (name !== undefined) next = name
  else if (next !== null) {
    if (figures[next] === undefined) throw new Error(`There is no figure “${next}”`)
    html += `<figure class="figure-${next}">${await figures[next]!(token)}</figure>\n`
    next = null
  } else html += marked.parser([token])
}

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(meta["title"]!)}</title>
<meta name="description" content="${escape(meta["description"]!)}">
<link rel="alternate" type="text/markdown" href="index.md">
<style>
${await Bun.file(`${here}/page.css`).text()}</style>
</head>
<body>
<main>
${html}</main>
<footer><a href="index.md">This page as Markdown</a></footer>
<script>
${await Bun.file(`${here}/page.js`).text()}</script>
</body>
</html>
`
await Bun.write(`${here}/dist/index.html`, page)
await Bun.write(`${here}/dist/index.md`, source)
await Bun.write(`${here}/dist/llms.txt`, source)
// Cloudflare sends no charset by itself, and the text has ’ and … in it.
await Bun.write(
  `${here}/dist/_headers`,
  `/index.md
  Content-Type: text/markdown; charset=utf-8
/llms.txt
  Content-Type: text/plain; charset=utf-8
`,
)
console.log(`${here}/dist/index.html`)
// The layout engine keeps Bun running.
process.exit()

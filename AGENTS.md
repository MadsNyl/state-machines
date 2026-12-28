# State machines

One page that explains a setup for fullstack Effect apps with state machines in XState v6: first the idea, then a recipe app as the example. It explains the setup, not that app, so the app is never named.

- `content.md` is the page. Everything it says is in there, figures too: `<!-- figure: name -->` draws the list, table or code right below it.
- `build.ts` turns it into `dist/index.html`, and copies the Markdown to `dist/index.md` and `dist/llms.txt` for agents. `page.css` and `page.js` go into the HTML.
- `bun run build`, then open `dist/index.html`.
- Live at https://state-machines.madsnylund.no. Deploy from `../infra`: `bun run deploy madsnylund.no/state-machines`.

Keep it short: few words, no bold, no all-caps. State, event, action and result have one colour each, everywhere; a new name gets its kind in `kinds` in `build.ts`.

The example, creating a recipe, is written for this page in the same style as the recipe app’s own machines. The drawing is made from its code, but the app next to it is drawn in `build.ts` and `page.js`: change them together, and run the machine in XState before publishing a change to it.

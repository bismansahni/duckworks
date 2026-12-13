# Duckworks

You run a rubber duck factory.

Start with one block of rubber. Choose how many machines you want and how many pieces each machine cuts. Every piece becomes a rubber duck.

Want to go faster? Hit Turbo. Too fast? The conveyor belt jams. Fix it yourself or wait for the maintenance crew.

Even if you close your browser, the factory keeps running.

All 12 Inngest primitives, just to make rubber ducks.

**[Play Duckworks →](https://duckworks.bismansahni.workers.dev/)**

[![Duckworks](docs/factory.jpg)](https://duckworks.bismansahni.workers.dev/)

## How does Inngest help?

Inngest keeps the factory running while you're away. Tap **Workflow** in the game to see what’s happening behind the scenes.

Built for Inngest’s [12 Days of Weird Workflows](https://www.inngest.com/12-days-of-workflows).

<details>
<summary>See all 12 Inngest primitives in action</summary>

| # | Inngest feature | What it does |
|---|---|---|
| 1 | [Durable steps](backend/workflow.mjs#L293-L313) | Remembers which cuts are already done. |
| 2 | [Fail fast](backend/workflow.mjs#L57-L94) | Stops the factory from making the same order twice. |
| 3 | [Invoke](backend/workflow.mjs#L259-L265) | Calls the inspector to check the order. |
| 4 | [Wait for event](backend/workflow.mjs#L291-L292) | Waits until the duck moulds are ready. |
| 5 | [Sleep and cancel](backend/workflow.mjs#L159-L186) | Sends the repair crew and calls them off if you fix the belt yourself. |
| 6 | [Concurrency keys](backend/workflow.mjs#L97-L104) | Lets four teams work on your order at once. |
| 7 | [Throttling](backend/workflow.mjs#L188-L196) | Limits how quickly orders can leave the factory. |
| 8 | [Debounce](backend/workflow.mjs#L217-L248) | Uses your final settings when you change your mind. |
| 9 | [Fan-out](backend/workflow.mjs#L266-L272) | Splits a big order among several teams. |
| 10 | [Priority](backend/workflow.mjs#L102-L117) | The duck wearing a crown gets to skip ahead in line. |
| 11 | [Batching](backend/workflow.mjs#L126-L156) | Groups several order slips into one update. |
| 12 | [Agent Evals](backend/workflow.mjs#L250-L258) | Two supervisors give different tips. Inngest measures which one helps more players avoid calling the repair crew. |

</details>

## Built with

- **Inngest** — Runs the factory.
- **Cloudflare Workers** — Hosts the application.
- **Cloudflare D1** — Remembers your orders.
- **Three.js** — Brings the factory and ducks to life.

<details>
<summary>Run Duckworks on your computer</summary>

You'll need Node.js 22.19 or newer.

```bash
npm ci
npm run dev
```

Open the [factory](http://127.0.0.1:4130) to play.

Open the [Inngest dashboard](http://127.0.0.1:8298) to see everything happening behind the scenes.

No cloud credentials required for local development.

### Running tests

```bash
npm test
npm run check
```

With the factory running, you can also test different scenarios.

```bash
npm run smoke              # Fix the belt yourself
npm run smoke -- --auto    # Wait for the repair crew
npm run smoke -- --normal  # Run at normal speed
npm run smoke -- --prevent # Prevent a jam
```

</details>

---

Made with 🐥 and an unnecessarily complicated amount of infrastructure.

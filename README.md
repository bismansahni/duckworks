# Duckworks

You run a rubber duck factory.

Start with one block of rubber. Choose how many machines you want and how many pieces each machine cuts. Every piece becomes a rubber duck.

Want to go faster? Hit Turbo. Too fast? The conveyor belt jams. Fix it yourself or wait for the maintenance crew.

Even if you close your browser, the factory keeps running.

All 12 Inngest primitives, just to make rubber ducks.

**[Run the factory →](https://duckworks.bismansahni.workers.dev/)** · [Find all 12 Inngest primitives](#the-12-inngest-primitives) · [Run locally](#run-locally)

[![Duckworks ready to turn one yellow block into eight ducks. Three numbered machines sit on a conveyor under a crowned rubber duck.](docs/factory.jpg)](https://duckworks.bismansahni.workers.dev/)

## Jam the belt. Close the tab.

1. [Open Duckworks](https://duckworks.bismansahni.workers.dev/). On your first visit, choose **Skip tour**. Leave the settings alone and press **Start factory**.
2. Press **Turbo** right away. The machines feed rubber twice as fast as one belt can carry it. Let the five-second warning run out.
3. When **Belt jam!** appears, **close the tab**. The crew is eight seconds away. Reopen Duckworks about 30 seconds later in the same browser profile.
4. Tap **8 ducks**. Look for **Belt repaired by → The crew** on the receipt. Open **Inngest** to see what happened while you were away.

On your next shift, hit **Add belt** before the warning expires. The second belt shares the load, the crew gets the day off and Turbo stays on. If you miss it, **Clear the belt** calls off the crew. Either repair restores normal speed for the rest of the order.

## How many ducks can you ship?

Pick **2–16 pieces per split** and **1–12 machines**. Each machine cuts every piece it receives. Each final piece becomes one duck.

| Pieces per split | Machines | What comes out |
| ---: | ---: | --- |
| 2 | 3 | 1 → 2 → 4 → **8 ducks** |
| 16 | 4 | **65,536 ducks** and a very busy freight dock |
| 16 | 12 | **281,474,976,710,656 ducks**. The quantum lab takes over. |

Even the biggest order needs only five casting jobs. [The production plan](backend/plan.mjs#L6-L20) groups up to 12 machines into at most six press cycles. The [press](backend/store.mjs#L189-L205) counts every cut with `BigInt`. Tap the final count to see the exact number and every intermediate total.

## The 12 Inngest primitives

Built for Inngest’s [12 Days of Weird Workflows](https://www.inngest.com/12-days-of-workflows). Tap the crowned duck or **Workflow** to see the trace for your order. Expand a row for timestamps and run IDs. Each feature below links to its implementation.

| Day | Primitive | What it does on the factory floor |
| ---: | --- | --- |
| 1 | [Durable steps](backend/workflow.mjs#L293-L313) | Checkpoint each press cycle so a retry can reuse completed cuts. |
| 2 | [Fail fast](backend/workflow.mjs#L57-L94) | The inspector throws `NonRetriableError` if someone tries to make a sealed order twice. |
| 3 | [Invoke](backend/workflow.mjs#L259-L265) | The controller calls the mould inspector and waits for a production plan. |
| 4 | [Wait for event](backend/workflow.mjs#L291-L292) | Wait for the moulds. The same [event and state check](backend/workflow.mjs#L44-L55) handles repairs and packing confirmations that can arrive early. |
| 5 | [Sleep and cancel](backend/workflow.mjs#L159-L186) | Give the player five seconds to add a belt, then eight seconds to clear a jam. Either intervention [cancels the crew’s trip](worker.mjs#L83-L87). |
| 6 | [Concurrency keys](backend/workflow.mjs#L97-L104) | Each order has four casting slots. A fifth lot waits for one to open. |
| 7 | [Throttling](backend/workflow.mjs#L188-L196) | The loading dock admits up to two dispatches per second per order. |
| 8 | [Debounce](backend/workflow.mjs#L217-L222) | Starting the factory sends the [last few dial readings](worker.mjs#L47-L58). A one-second pause turns them into one launch. |
| 9 | [Fan-out](backend/workflow.mjs#L266-L272) | Split the order across two to five casting jobs, each with its own event ID. |
| 10 | [Priority](backend/workflow.mjs#L102-L117) | The crowned duck’s batch gets a 60-second advantage when the casting queue backs up. |
| 11 | [Batching](backend/workflow.mjs#L126-L156) | Collect up to four casting slips or wait two seconds, then update the manifest once. |
| 12 | [Agent Evals](backend/workflow.mjs#L250-L258) | Frank and Bob try different warnings and repair tools. Inngest [scores each variant](backend/workflow.mjs#L349-L353) on whether the order ships without a crew visit. |

**Try a duplicate.** After shipping, open **Workflow → Test a duplicate order** and expand **Fail fast**. A normal run records a passed inspection. This button exercises the rejection path, so you can see the refusal without making another flock.

## What keeps running when you leave?

The browser draws the factory. A Cloudflare Worker accepts controls and serves six Inngest functions. Inngest schedules the work, and Cloudflare D1 keeps the order, receipt and trace.

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Cloudflare Worker
    participant I as Inngest
    participant D as D1
    B->>W: Turbo on one belt
    W->>D: Save the jam deadline
    W->>I: Schedule the repair crew
    I->>W: Check the belt after 5 seconds
    W->>D: Record the jam
    B->>W: Read order
    W-->>B: Belt jam!
    Note over B: Tab closes
    I->>W: Send crew after 8 seconds
    W->>D: Clear jam and restore normal speed
    W->>I: Belt cleared
    I->>W: Resume production and pack the order
    W->>D: Save receipt
    B->>W: Reopen with saved order ID
    W->>D: Look up order
    W-->>B: Receipt and trace
```

The browser [remembers the active order ID](src/main.js#L549-L564). On return, it reads the latest state. [Versioned writes](backend/store.mjs#L85-L108) keep a button press and a workflow step from silently overwriting each other. Each [poll](worker.mjs#L65-L73) uses a primary-key lookup and returns HTTP 204 when nothing changed. Order records expire after seven days.

<details>
<summary>What exactly do Frank and Bob measure?</summary>

Inngest assigns each order to one of two rule-based supervisors. Frank says “Prevent jam” and uses a vacuum. Bob says “Share the load” and uses a spring. The experiment scores a success whenever the order ships without a crew visit, including smooth runs. Neither supervisor needs a model key.

The separate [D1 repair counters](backend/store.mjs#L222-L225) cover only orders that jammed. They track whether the player cleared the belt within seven seconds.

</details>

## Run locally

Use Node.js 22.19 or newer and npm. The local demo needs no cloud credentials.

```sh
npm ci
npm run dev
```

Open the [factory](http://127.0.0.1:4130) and the [Inngest dashboard](http://127.0.0.1:8298). The launcher builds the frontend, migrates local D1, starts Wrangler and registers the functions. Restart it after frontend changes.

<details>
<summary>Local setup options and tests</summary>

The [launcher](scripts/dev.mjs) strips cloud credentials from its child processes. On first start it [downloads and verifies](scripts/cli.mjs) the pinned Inngest CLI. To use your own installation, set `DUCKWORKS_CLI` to the absolute path of the executable. Override `PORT` and `DUCKWORKS_DEV_PORT` to change the ports. Keep the port immediately after the Inngest port free for Connect.

```sh
npm test
npm run check
```

The [factory tests](tests/line.test.mjs) cover all 180 settings and jam timing. The [D1 tests](tests/store.test.mjs) check concurrent writes, score accounting, expiry and query plans. The check command builds the Worker and runs a deployment dry run.

With the local stack running, open a second terminal to exercise all four paths.

```sh
npm run smoke              # Clear the jam yourself
npm run smoke -- --auto    # Let the crew repair it
npm run smoke -- --normal  # Stay at normal speed
npm run smoke -- --prevent # Add a second belt in time
```

The [smoke tests](tests/smoke.mjs) inspect Inngest run statuses and deliberately submit a duplicate to verify the terminal rejection.

</details>

<details>
<summary>Deploy a separate copy</summary>

1. Pick a unique Worker name. Create a database with `npx wrangler d1 create YOUR_DATABASE`. Replace the live Worker name, database name and database ID in [wrangler.jsonc](wrangler.jsonc). Use a distinct rate-limit namespace if sharing an account.
2. If two copies share an Inngest environment, change the app ID and event prefixes in [the workflow](backend/workflow.mjs) and [the Worker](worker.mjs) before deploying.
3. Authenticate Wrangler, then run `npm run build` and `npx wrangler d1 migrations apply DB --remote`.
4. For the first deploy, put only `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` from the same Inngest environment in a private JSON file outside the repository. Run `npx wrangler deploy --secrets-file /path/to/secrets.json`. Keep Cloudflare deployment credentials out of the Worker and client assets.
5. Sync the deployed `/api/inngest` URL in Inngest Apps. Check `/api/health` for configuration, then run an order and inspect the trace to verify delivery.

</details>

## Artwork and sound

The factory, crew, ducks and harbour use original Three.js geometry and SVG artwork. A canvas fallback draws locally rendered WebP parts on devices with software graphics or without WebGL 2. Web Audio supplies the squeaks. Typefaces are Fraunces and Figtree. Icons are from Lucide. [Third-party notices](public/notices)

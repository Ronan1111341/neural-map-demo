# Neural Map

**A live simulation of an overnight AI studio, drawn as a map of living cells.**

**▶ [Try the live demo](https://ronan1111341.github.io/neural-map-demo/)** · it runs in your browser, no install. A one-minute guided tour starts on your first visit.

The neural map is the control screen for the AI system I run on my own computers at home. In the evening I hand a batch of tasks over from Claude. Overnight, three local models on my graphics card and the spare computers on my network work through them, and by morning the results are filed in the right project folders. It has cut the production work on my projects by more than half.

The interface is meant to feel alive. Every area of the studio is a nucleus joined to the program in the middle. The AI decides where each result belongs: new folders bud off a project, files float out to their place, and while a model works on a task, its seed floats inside the project's nucleus. You can tell which model is working, and what every agent is doing, at a glance. The whole studio lives inside a security bubble that fights off attacks from the internet while the work carries on.

This repository rebuilds that interface as an animated simulation, so you can watch a whole night run in a couple of minutes.

![The neural map mid-night: an attack has been steered into the amber decoy cluster at the top left, and antibodies from the security nucleus are holding it](docs/security-attack.jpg)

> This is a 2026 rebuild with made-up sample data: every project, folder, file, task and computer name is invented. The real system runs on my own machines.

## The problem

Claude is very good at thinking through a project and planning the work. A lot of that work is then long, repetitive and well defined: cleaning text, tagging scenes, writing unit tests, upscaling images, backing things up. Running all of it in the cloud costs money and needs me at the keyboard. Local models cost nothing extra to run, but three things were hard:

- **One graphics card.** Only one model fits on the GPU at a time, and swapping models takes minutes. Tasks for two models had to share it without wasting the night.
- **Order and filing.** Some tasks depend on others, a chapter has to be cleaned before it can be tagged, and every result had to end up somewhere I could find it in the morning.
- **Seeing what is going on.** With work spread over several computers overnight, I needed to know at a glance what was running, what was waiting and what had gone wrong.

## How it works

### The night

The clock starts at 22:00. Claude hands over a batch of about 30 tasks across four projects, and a few more arrive after midnight. The night ends when every task is done, or at 06:00, and the morning report opens.

### The map

| Area | What it shows |
|------|---------------|
| **The program** | The centre of the studio. Every area hangs off it and every task passes through it. |
| **Projects** | One nucleus per project, folders around it and a dot for every file. Green rings show how much of tonight's work is done. |
| **GPU desk** | The graphics card. The ring of small cells are the model's calls while it works, in the model's colour. |
| **Machine, Network, Services, Management** | The studio itself. A spare computer on the Network lights up when work runs on it. |
| **Task tank** (bottom left) | Tasks waiting their turn, coloured by project. Hollow cells are waiting for another task to finish first. |
| **Security bubble** | The membrane round the whole studio. The internet reaches it through one gate. |
| **Security nucleus and decoy cluster** | The shield nucleus at the top left, and the small amber cluster of fake data joined to it. Attacks end up in the decoy cluster, never in the studio. |

Every cell shows an icon instead of a name, which keeps the map clean. Hover over a cell to read its name, or switch names on with the label button.

### A task's journey

1. It waits in the **task tank**.
2. **Captain** takes it out and plans it. It fades out of the tank and is born with a flash inside the project nucleus where it will live.
3. **Conductor** gives it the GPU lease, loading the right model first if needed. While the model works, the seed glows in that model's colour and floats around inside the nucleus.
4. When it is done, **Wayfinder** decides where the result belongs, makes a new folder if one is needed, and the seed floats out and settles as new files.

### The crew and the models

| Agent | Job |
|-------|-----|
| **Captain** | Takes ready tasks out of the tank in order, never more than three queued for the GPU, and adds a follow-up task when a run turns up a problem. |
| **Conductor** | Runs the GPU desk: one lease at a time. It prefers tasks for the model already loaded, because a swap takes about three minutes. |
| **Wayfinder** | Files every result. It creates folders the first time a kind of result needs one. |
| **Sentinel** | Guards the security bubble. |

**Gemma 4** (the gold orb) handles reading and writing text. **Qwen** (the violet shapes) handles code and structured output. **Art AI** (the flower) paints concept art and previews from the prompts the other models write. Work that needs no model, such as upscaling images or backups, goes to the spare computers on the network. Open **Details** in the top right to see the GPU and what each agent is doing.

If a run fails, the task goes back in the tank to try again. If it fails twice, it waits under **Needs attention** for a person.

### The security bubble

A few times a night something on the internet tries to get in: a port scan, password guessing, or a tampered model download. Sentinel deals with each one in five steps while the studio keeps working:

1. **Detect:** the attack hits the gate and is blocked there.
2. **Redirect:** the attack is quietly steered into the **decoy cluster**, a small cluster of fake data joined to the studio only through the **security nucleus**.
3. **Decoy:** the decoy cluster feeds it false data, such as fake logins and an endless stream of junk files, and the security nucleus sends out **antibodies** that find each attacker and hold it.
4. **Analyse:** Sentinel studies what it tried, in real time, and what it learns streams back to the security nucleus.
5. **Contain:** the attack is shut down, the antibodies head home, and an incident report is filed in `ops / security`.

A card on the right follows each attack step by step. The lightning button sends a test attack whenever you like.

## Run it

Plain HTML, CSS and JavaScript. No build step and no dependencies.

**Quickest:** download the repository and open `index.html` in Chrome, Edge or Firefox.

**With a local web server:**

```bash
git clone https://github.com/Ronan1111341/neural-map-demo.git
cd neural-map-demo
python3 -m http.server 8080
```

Then open <http://localhost:8080>.

**Things to try**

- Replay the guided tour with the compass button, or skip it with `?tour=0`.
- Hover over or tap any cell: a task seed, a folder, a file or a GPU call.
- Use the chips at the top to zoom onto one area, and the project chips at the bottom to highlight one project. Drag to move the map, scroll or pinch to zoom, double-click to fit it again.
- Press the lightning button to send a test attack at the security bubble.
- Press the red power button for an **emergency stop**: every lease is dropped, the GPU is unloaded and unfinished work goes back in the tank until you restart.
- Open the **Computers**, **Projects**, **Files** and **Needs attention** tabs for lists from the same night.
- Speed up to 15× to see a whole night in about 20 seconds, then read the morning report (the chart button).
- Add `?seed=42` to the address to replay one night exactly.

**Run the tests** (Node 18 or later):

```bash
npm test
```

## Under the hood

```
index.html          Layout: tabs, area chips, map canvas, models panel, studio bar, report
css/styles.css      Night theme, models panel, incident card, drawer, report, tour
js/icons.js         One small icon set drawn both as SVG and on the canvas
js/sim.js           The simulation engine: the night's tasks, Captain, Conductor and
                    Wayfinder, the GPU lease, spare computers, retries, Sentinel's
                    attacks and the report.
                    Pure functions, no DOM, so it runs in Node for tests. Seeded random
                    numbers make every night repeatable.
js/app.js           Draws the map on a canvas: floating cells, membranes, links, seeds,
                    GPU calls, the task tank, the security bubble and the effects
                    (births, sparks, lightning, dawn); pan and zoom; tooltips and tabs
js/tour.js          First-visit guided tour
test/sim.test.js    Tests for the studio rules and whole simulated nights (node:test)
```

Three design choices matter most:

- **One lease, one owner.** The GPU desk hands out exactly one lease at a time, and only to a task for the model that is loaded. The tests check this on every step of whole nights.
- **The AI chooses where results live.** Folders are not set up in advance. Wayfinder creates them as results arrive, which is why new cells bud off the projects during the night.
- **Seeds live on the screen, cells live in the world.** Projects, folders and files float with simple physics in world space. Task seeds are drawn in screen space, so a seed can leave the tank in the corner and find its project wherever you have moved the map.

## My role

I designed and built the real neural map for my own studio: the idea of showing the system as living cells, the task tank, the GPU desk with one lease at a time, the model profiles and the crew of simple agents that plan, run and file the work.

For this public demo I set the requirements and the design and directed an AI coding assistant (Claude) to write the code. Then I reviewed and tested the result.

## Possible next steps

- Connect the map to a real task queue over WebSockets
- A timeline to replay last night, task by task
- Per-model cost and time savings in the morning report

## Licence

MIT

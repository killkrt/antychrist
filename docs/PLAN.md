# Antychrist — Plan

Milestones and tasks, in the order they are built.

- **What the game is:** [CONCEPT.md](CONCEPT.md) (Italian, written by the owner). Section numbers below (§) point there.
- **Where the work stands:** [progress/](progress/), one file per milestone.
- **What the game looks like:** `ART_DIRECTION.md`, created in M2.

## Ground rules

- **Personal game.** It runs on the owner's Mac, in the browser, in Italian. A shop release, accounts, online features, other languages and phones are outside the plan.
- **Tasks are outcomes.** Each task says what exists when it is finished. How to build it is the developer's choice, starting from CONCEPT §10; choices worth remembering go in the milestone's progress file under *Decisions*.
- **One milestone at a time.** A milestone closes only when every *Done when* line has been checked by running the game or the simulation, and by looking at screenshots for anything visual.
- **Owner checkpoints (👤).** A task or milestone marked 👤 needs the owner's answer before it closes.
- **Visual bar from M2 on.** Everything shipped from M2 onward meets the *Visual bar* below; a feature with placeholder looks is unfinished.

## Visual bar

The game is a small 3D diorama of forest floor, seen from a tilted camera: modern, carefully lit, made by one hand.

- **Light is the star.** Soft natural light that changes with hour, weather and season, with real shadows and depth. The time of day is readable from the light alone.
- **Light carries meaning.** Shade and canopy show cover; open ground looks exposed. What the light shows is what the predators see.
- **Readable at a glance.** Ants, trails, food and predator signals stand out at the default camera in every light, night included. When beauty and readability disagree, readability wins (CONCEPT pillar 4).
- **One family.** One palette, one pair of typefaces, one icon set drawn for this game with shared proportions and line weight. Menus and panels share spacing, corners and motion.
- **Everything is designed.** Every button, icon, panel and object is made for this game and follows `ART_DIRECTION.md`. Emoji, stock-looking controls, mixed styles and decoration without a purpose count as defects.
- **Calm motion.** Animations are short and serve understanding.
- **Judged by eye.** Every visual task ends with the developer looking at screenshots of dawn, day, dusk and night and comparing them with `ART_DIRECTION.md`.

## Milestones

| # | Name | Result | Owner checkpoint |
|---|---|---|---|
| M0 | Foundations | A world that generates and runs without a screen | — |
| M1 | A living colony | The colony feeds itself, visible in a plain 3D view | 👤 camera and readability |
| M2 | Look and feel | The final visual style: diorama, light, interface, icons, menus | 👤 style choice and approval |
| M3 | Pheromones | The player paints scent and reads the trail | 👤 playtest: do the ants respond? |
| M4 | Predators | Bird, spider and fly, each loss explained | 👤 playtest: do I understand my losses? |
| M5 | A full year | Seasons, weather, rivals, winter, ending, save and load | — |
| M6 | Polish | Pacing, hints, final visual pass | 👤 full playthrough |
| M7 | Sound *(optional)* | Ambience and audible signals | 👤 decide whether to build it |

---

### M0 — Foundations

**Goal:** a world that exists, advances in time and gives the same result every time it is replayed.

| Task | Outcome |
|---|---|
| T0.1 | The project is set up with version history. One command starts the game, one runs all checks. |
| T0.2 | A map is generated from a seed number: terrain, cover, height and zones, with the guarantees of §4.2 (nest near the centre, covered and open areas, a clearing between nest and part of the food, food at different distances). |
| T0.3 | Time runs: steps, day phases, days, and the speeds of §4.1. |
| T0.4 | The whole state of a game can be written to a file and restored from it. |
| T0.5 | A screenless runner plays any number of games and prints statistics. It includes the "None" automatic player, who does nothing. |
| T0.6 | A check proves that the same seed and the same player actions give the same game. |

**Done when**
- Maps from 100 different seeds all respect the §4.2 guarantees.
- The same-seed check passes.
- A game saved, restored and continued ends exactly like the same game left uninterrupted.

---

### M1 — A living colony

**Goal:** with no input at all, the ants explore, find food, form trails and grow (CONCEPT pillar 1), and the owner can watch it happen in 3D.

| Task | Outcome |
|---|---|
| T1.1 | Ants behave as in §4.4: explore, pick up a load, return, deposit and recruit others. |
| T1.2 | Home scent and trail scent exist, evaporate and spread as in §4.5. |
| T1.3 | The four food sources of §4.6 appear and behave as described (fruit rots, honeydew renews, and so on). |
| T1.4 | The colony keeps stores, eats, raises brood and decides how many ants go out (§4.3). |
| T1.5 | A first 3D view shows terrain, nest, ants and food in a plain look. The camera moves, zooms and turns. |
| T1.6 | Time controls (pause, 1×, 3×, 10×) and a minimal readout: day, phase, workers, stores. |
| T1.7 | The screenless runner reports for each seed: outcome, peak number of workers, loads collected. |

**Done when**
- On 100 seeds the colony finds the nearby food and forms stable trails.
- With two ways to the same food, the shorter one carries most of the traffic in at least 80% of cases.
- When a source runs out, its trail disappears within one day and the colony finds another.
- No ant walks in circles forever.
- With 400 ants the view stays smooth on the owner's Mac, and single ants and trails can be told apart at the default camera.
- 👤 The owner watches a colony for a few minutes and confirms the tilted view is comfortable to read.

---

### M2 — Look and feel

**Goal:** the game gets its final visual identity, which every later milestone keeps.

| Task | Outcome |
|---|---|
| T2.1 | 👤 Two or three clearly different looks, shown as real screenshots of the same game scene (not descriptions). Each shows palette, light, materials, typeface and sample icons, and says whether it relies on outside material (3D models, textures, fonts). The owner picks one. |
| T2.2 | `docs/ART_DIRECTION.md` records the chosen look: palette, light by time of day, materials, typefaces, icon rules, interface rules, reference screenshots. |
| T2.3 | The diorama: every terrain type, plants, stones, roots, water and the nest are recognisable. Cover is visible as canopy and shade. |
| T2.4 | Ants look alive (walking, carrying). Each food source is recognisable and shows how much is left. |
| T2.5 | Lighting: dawn, day, dusk and night each have their own light and shadows. Night stays readable. |
| T2.6 | Interface foundation: type, colour, spacing, panels and buttons. The top bar of §9 and the time controls are rebuilt on it. |
| T2.7 | Icon set: one family covering everything §9 needs (pheromones, views, predators, food, weather, resources, speeds). |
| T2.8 | Menus: main menu (new game with seed, continue, settings), pause menu, settings. |

**Done when**
- Screenshots at dawn, day, dusk and night match `ART_DIRECTION.md` and meet every line of the *Visual bar*.
- Ants, trails and food stand out at the default camera in all four lights.
- The view stays smooth with 400 ants on the owner's Mac.
- No placeholder is visible anywhere in the game.
- 👤 The owner approves the result.

---

### M3 — Pheromones

**Goal:** the player's only tool works (CONCEPT pillar 2): painting scent changes what the colony does, and the trail can be read.

| Task | Outcome |
|---|---|
| T3.1 | Essence: the reserve of §5.1, visible in the top bar. |
| T3.2 | Recall, Repulsion and Alarm with their effects, durations, costs and side effects (§5.2). |
| T3.3 | Brushes: paint on the ground, erase one's own pheromones for free, change brush size, paint while paused. |
| T3.4 | The three trail views of §5.3 (Density, Age, Intensity), coloured against the threshold of the predator that reads each one. |
| T3.5 | Pheromones in the world: the three are told apart at a glance and visibly fade as they evaporate. |
| T3.6 | The "Random" automatic player, and every player action recorded so that a game can be replayed. |

**Done when**
- Recall moves a trail under cover within half a day.
- Repulsion splits one flow into two.
- Alarm empties an area in under 20 steps.
- The Random player collects no more than the None player.
- 👤 **Playtest gate.** The owner plays and answers: *when I lay scent, do the ants do what I expected often enough that I want to try again?* If not, scent weights and the share of random steps are revised before M4 starts.

---

### M4 — Predators

**Goal:** efficiency has a price (pillar 3) and every loss has a visible reason (pillar 4).

| Task | Outcome |
|---|---|
| T4.1 | The shared predator behaviour of §6.1: sense, attention, signal, action, memory. |
| T4.2 | Bird: reads density in the open, announces itself with a shadow on the ground (§6.2). |
| T4.3 | Spider: reads trail age, builds a visible web from dusk (§6.2). |
| T4.4 | Parasitic fly: reads intensity, hovers before coming down (§6.2). |
| T4.5 | Chronicle (§8): every relevant event recorded with its cause and shown as an Italian sentence; clicking an entry centres the view on it. |
| T4.6 | Threats panel with each predator's attention, and "Why?" explaining what attracted it, where, with which values and for how long (§5.3). |
| T4.7 | The screenless runner reports losses per predator. |

**Done when**
- Each predator reacts to its own measure and ignores the others (a dense but new trail calls the bird and not the spider, and so on).
- Every loss is explained on screen.
- Every signal leaves time to react at 1× and is visible in every light.
- The triangle of §6.3 holds.
- 👤 **Playtest gate.** The owner plays and answers: *when I lose ants, do I understand what I did to attract the predator, and do I choose differently next time?* If not, signals and trail views are revised before M5 starts.

---

### M5 — A full year

**Goal:** a complete game from spring to the thaw, which can be won and lost.

| Task | Outcome |
|---|---|
| T5.1 | Seasons change food, day length, rain and active predators (§4.7), and the diorama changes its look with them. |
| T5.2 | Weather: rain (announced the day before, washes scent, floods low ground) and summer heat (§4.7), both visible in the world. |
| T5.3 | Forecast panel: tomorrow's weather and food about to expire (§9). |
| T5.4 | Rival colony: a visible scout follows the trail; a raid comes the next day (§6.2). The screenless runner reports raids suffered. |
| T5.5 | Winter, victory and defeat (§7). |
| T5.6 | End screen: the map with all the year's trails overlaid, losses per predator, key moments of the chronicle. |
| T5.7 | Save and load from the menus. |
| T5.8 | The "Prudent" automatic player, and balance tuned to the targets below. |

**Done when**
- A full year can be played from the main menu to the end screen, won and lost.
- On 100 seeds the None player survives winter between 10% and 30% of the time, and the Prudent player at least 60%.
- 100 seeds × 36 days run with no errors and no impossible states (negative ants or stores, ants off the map or inside a stone).
- A game saved and loaded from the menus continues exactly where it stopped.

---

### M6 — Polish

**Goal:** a full game is a pleasure to play from start to finish.

| Task | Outcome |
|---|---|
| T6.1 | Automatic pause on the four events of §4.1, each of which can be switched off. |
| T6.2 | Pacing tuned using the risk table of §13. |
| T6.3 | A light tutorial made of hints that appear the first time something happens. |
| T6.4 | Readability pass on the map: anything the owner struggled to see during the playtests is fixed. |
| T6.5 | Final visual pass: every screen compared with `ART_DIRECTION.md`; transitions and small details brought to the same level. |
| T6.6 | 👤 The owner plays a full year. |
| T6.7 | A larger wood (144 cells a side) with trees that are obstacle, shelter and source of food. Asked for by the owner; done before T6.6. |

**Done when**
- A full game lasts 30–60 minutes, with no stretch longer than two minutes at 3× in which there is nothing to decide or discover.
- Every screen meets the *Visual bar*.
- 👤 The owner finishes a game and reports no blocking problem.

---

### M7 — Sound *(optional)*

👤 When M6 closes, the owner decides whether to build this milestone.

**Goal:** the forest floor can be heard, and dangers are audible as well as visible.

| Task | Outcome |
|---|---|
| T7.1 | 👤 A sound direction is proposed with short samples; the owner picks. |
| T7.2 | Ambience that follows time of day, weather and season. |
| T7.3 | Each predator signal has its own sound. |
| T7.4 | Interface sounds, and volume controls in the settings. |

**Done when**
- Every predator signal can be recognised with eyes closed.
- Sound can be adjusted and switched off from the settings.
- 👤 The owner approves the result.

---

## After the plan

Ideas kept for later, and things never to build, are listed in CONCEPT §12.

## Progress files

Each `progress/M<n>.md` holds, for its milestone: status, one row per task (state, date, how it was checked), the result of every *Done when* line, problems, and decisions. Task descriptions live only in this plan.

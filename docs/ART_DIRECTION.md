# Antychrist — Art direction

The look of the game, chosen by the owner on 2026-12-23: **Sottobosco vero**, woodland that seems photographed from up close. Everything shipped from M2 on follows this page. The rejected looks are in [looks/](looks/).

## In one sentence

A square of real forest floor, cut out and set on a dark ground, photographed with a macro lens by someone who wants you to see the ants.

## Reference pictures

Same map (42), default camera. New work is compared with these.

| Dawn | Day | Dusk | Night |
|---|---|---|---|
| ![dawn](art/dawn.jpg) | ![day](art/day.jpg) | ![dusk](art/dusk.jpg) | ![night](art/night.jpg) |

[Main menu](art/main.jpg) · [Icons](art/icons.jpg) · Scents by [day](art/scents-day.jpg) and [night](art/scents-night.jpg) · [Trail views](art/views.jpg) · Predators: [bird](art/predator-bird.jpg), [spider](art/predator-spider.jpg), [fly](art/predator-fly.jpg), [rival scout](art/predator-rival.jpg), [raid](art/predator-raid.jpg)

Seasons and weather (M5): [summer heat](art/season-summer-heat.jpg) · [autumn](art/season-autumn.jpg) · [winter](art/season-winter.jpg) · [rain](art/weather-rain.jpg) · [flood](art/weather-flood.jpg) · [end screen](art/ending.jpg)

Trees (M6): [an oak in autumn, cut open because food lies behind it](art/tree-oak-autumn.jpg) · [what falls from them](art/tree-food.jpg)

The first four, the main menu and the trees show the wood of 144 cells. All the others show the smaller wood of before, without trees: they still hold for what they are about, not for the ground.

## Who may be bright

Woodland is busy, so colour is rationed. This rule comes before realism.

1. **Food** has the strongest colours: strawberry red, honey orange, beetle teal, pale seed.
2. **Trail** is violet, the one hue the ground never has.
3. **Ants** are the darkest thing on the ground, with a lit edge: warm by day, moon-blue at night.
4. **Everything else** stays in earths and greens. Litter is held back in colour; plants are deep green.

The player's scents and the predators' signals sit at levels 1 and 2. They must differ from violet and from each other in shape as well as in hue (next section).

## Scents and trail views

Each has a colour **and** a shape, so that none depends on colour alone.

| On the ground | Colour | Shape |
|---|---|---|
| Trail of the ants | Violet | A cloud with soft edges |
| Recall | `#3fae7a` green | Waves that run away from the nest |
| Repulsion | `#4a86d8` blue | Hatching with a firm edge, like a fence; it hides the violet under it |
| Alarm | `#ef5a3c` red-orange | Rings that spread from the centre |

- **Fading is visible**: colour thins out and Recall and Repulsion break up into islands before they go.
- **The brush** is a ring in the colour of the scent, never hidden by plants. Dashed bone is the eraser, dashed amber means too little Essence.
- **Views** darken the ground a little and share one scale: bone far from the threshold, amber close to it, burning orange past it. Density is dots, age is hatching (leaning the other way from Repulsion), intensity is a plain wash with a pale line at the threshold.
- **The legend** shows those colours in a strip under each gauge; the turn to orange falls on the threshold mark. Shader and strip both take them from `SCALE` in `src/ui/world/views.ts`.
- **The label under the pointer** gives the values of that spot, in a small panel below and to the right of the pointer, never over the cell being painted. Its lines are ash, amber or burning by the same rule as the legend.

## Predators and their signals

| Predator | Signal | What is drawn |
|---|---|---|
| Bird | Its shadow: faint and circling while it watches, sharp and dark as it comes down | A blackbird, about nine ants long, orange beak and eye ring |
| Spider | A web that grows thread by thread through dusk | A garden spider with a pale cross; pale silk, brighter than the ground in every light; one cocoon for each ant caught, where it was caught. Ants in the web kick and twist; the caught one is lifted among the threads, and the spider goes to it and winds the silk round it |
| Fly | It hovers over the trail, lower and lower | A hump-backed fly, larger than in nature; wings are a pale blur |
| Rivals | A scout that comes along the trail | Ants like ours, larger and brick red with a lit red edge; a raid is a single file of them |

- **The toothed ring** is the one sign shared by all: bone-white, teeth pointing inwards, never hidden. It closes in as time runs out, and ends as wide as the place in danger; for the spider, as wide as the stretch of trail to cover. No other thing on the ground has teeth.
- **A plain ring that opens** answers the player who asked "where?": from the chronicle, "Why?" or the T key.
- **An ant with a pale egg on its back** will die within a day.
- **Shadows of the bird** fall on everything, plants and ants included.
- Models are in `src/ui/world/predatorModels.ts`: drawn by us, with small overlapping parts (feathers, joints) instead of smooth skins.

## Trees

Pine, cherry and oak, six to eight in a wood. Code in `src/ui/world/trees.ts`.

- **Only the foot is drawn**: a wide trunk that fades out above, and roots that spread on the ground. The crown is never seen, only its shade.
- **Told apart by the bark**: red plates (pine), dark with fine rings (cherry), grey and furrowed with moss (oak).
- **A trunk never hides the game.** When food, a danger, the nest, the brush or several ants are behind it, it opens: what is left is a low stump with dark wood inside, and the ants show over it. It closes again when nothing is behind. One ant passing by is not enough.
- **The shadow of the trunk is short**, whatever the hour: a true one would darken half the view.
- **What falls keeps the colours of food**: dark red cherry, amber acorn, pale pine seeds with a wing. It drops from above the view and hops once.

## Keeping ants visible

- **The ground clears where ants pass and where the player paints.** Litter, grass and plants shrink away from trails, food and the nest, and grow back when traffic stops. Tall plants keep a wider distance.
- **Ants behind something show through** as a faint shape.
- **Trail, food and ants shine by themselves** a little at night.
- New scenery taller than an ant uses `yieldToAnts` (`src/ui/world/trail.ts`).

## Light

One lamp is both sun and moon; it goes out, moves and lights again. All values are the `MOMENTS` table in `src/ui/world/daylight.ts`.

| Time | Light | Feeling |
|---|---|---|
| Dawn | Low from the left, pale pink; lilac sky | Cool, soft, long shadows |
| Day | High from behind, warm white | Clear, full colour |
| Dusk | Low from the right, orange | Hot, long shadows |
| Night | High moon, blue | Dark but readable: open ground is grey-blue, cover nearly black |

- **Cover is shade.** Leaves that are never drawn cast broken shadows on covered cells at every hour, and plants stand there. Open ground is evenly lit. What looks exposed is exposed.
- Moving things have soft patches as shadows, stretched away from the lamp; still things have true shadows.
- Seasons and weather change this table and the scenery colours, never the rules above.

## Seasons and weather

All eased values are in `src/ui/world/climate.ts`: nothing jumps, unless a game has just been opened.

| | What changes |
|---|---|
| Spring | Deep greens, celandines in flower |
| Summer | Moss and grass turn yellow, celandines are gone |
| Autumn | Ferns and grass brown, more leaves on the ground as the days pass. Their colours are muted: a red leaf would look like food |
| Winter | Snow settles on whatever looks up; scents disappear under it. Seen only at the end |
| Rain | Grey light, streaks, rings on the ground, dark wet earth |
| Flood | A sheet of clear water over the low ground, at the height the rules use (7% of the flooded cells still look dry, at the edges) |
| Heat | Open ground bleached almost white. Shade keeps its colour, so what is safe can be told at a glance |

- **Weather never hides ants or trails.** Rain streaks are thin and pale; water is clear.
- **The end map** shows the three seasons in green `#9ed46a`, yellow `#ffcc5c` and orange `#f0744a`, laid over each other on a darkened map. The same colours are in `ending.ts` and `page.css`.

## Materials

- Ground, bark, stones, ferns, wood sorrel, celandine and the bark of the trees are scans from Poly Haven (CC0). List in [CREDITS.md](../public/assets/CREDITS.md).
- What we draw ourselves (ants, food, fallen leaves, grass, water, nest) stands beside photographs: natural proportions, small irregularities, plausible gloss. No flat colours, no outlines.
- Food shows what is left by losing parts: bites, legs and wing cases, single seeds, single drops. Fruit browns and wrinkles as it rots.
- More outside material must be CC0 or as free, and light: one plant is at most about 2500 triangles.

## Lens

Top and bottom of the picture slightly out of focus, darker corners, a trace of glow. The player can switch the soft focus off. The middle of the picture, where one plays, is always sharp.

## Type

| Use | Face |
|---|---|
| Title of the game and headings | Young Serif |
| Everything else, and **every number** | Figtree |

Young Serif has old-style figures in which 0 reads as o: never use it for numbers. Text is at least 12.6 px, and grows with *Dimensione dei testi*.

## Interface

- **Colours:** bone `#f1ead9` text, ash `#c3bca5` secondary text, straw `#e9dcb8` for the selected thing and main button, moss `#1b2118` to `#12170f` panels, amber `#f0b45a` for gauges and warnings. They are the variables at the top of `src/ui/page.css`.
- **Panels:** nearly opaque moss, a hairline of straw, corners of 10 px; controls inside have 7 px. Gaps are multiples of 8 px.
- **Selected** is a straw background with dark content. **Hover** is a faint light wash. **Keyboard focus** is a straw outline.
- **Motion:** 140 ms for controls, 220 ms for pages, nothing that bounces. The system setting for reduced motion is respected.
- Menus lie over the living world, never over a flat background.
- **Top** of the screen tells how things are, **bottom left** is what the player does, **bottom right** is how the player looks. Under the top bar, dangers stand on the left, the forecast and the chronicle on the right. The middle stays free, except for the short line that announces a signal. Explanations open above their own buttons.
- **Hints** ([picture](art/hint.jpg)) stand at the bottom, between what the player does and how the player looks; in a narrow window, just above. One at a time, a title and at most four lines. The buttons they talk about get a straw ring that breathes slowly.
- Only what works is shown: no disabled buttons for features to come.

## Icons

All in `src/ui/icons.ts`, drawn for this game.

- 32 × 32 grid, about 2.5 units of margin, one line of 1.7 with round ends and joints.
- The main shape has a light wash of its own colour (18%); secondary parts are lines only; small solid dots where needed.
- Animals from above, plants and things from the side.
- Only the three scents have a colour of their own, through `--wash` and `--wash-strength`.
- Every icon must be recognisable at 24 px.

## Sound

The owner chose **Bosco vero** on 2026-12-23: the wood as it sounds, recorded from life. The rejected directions are in [sounds/](sounds/index.html).

- **The wood is in Liguria, near Savona.** Only animals that live there are heard, each in its own season and at its own hour. The table is `CALLS` in `src/ui/sound/soundscape.ts`.
- **The hour can be told by ear**: blackbird and robin at dawn and dusk, scops owl and crickets at night, nightingale on spring nights, tawny owl in autumn.
- **Sound carries meaning.** Cicadas alone mean that the sun is dangerous; rain silences every animal; under the snow only the wind is left.
- **Dangers are noises of nature**, never melodies: beating wings and a dive (bird), silk pulled tighter and tighter (spider), a buzz (fly), three short runs of steps (rival scout), a march that grows (raid), far thunder (rain tomorrow), two hollow knocks (hunger).
- **The wood falls silent when a danger is told**, so that the warning stands alone. Warnings come from the side of the screen where the thing happens.
- **The player's hand** is answered by small dry things: a twig, leaves. Quieter than any danger.
- While the game is still the wood goes on, softer.
- New recordings must be CC0, and of species found in Liguria.

## Pace

60 pictures per second with 400 ants on the owner's Mac. Sharpness gives way first, by itself. Anything new is measured with 400 ants out before it is accepted.

# Xiaohei's Garden

**English** · [简体中文](README.zh-CN.md) · [Play online](https://yxcy1110.github.io/Xiaohei-s-Garden/garden-en.html?lang=en)

## Creative references

This independent fan demo draws on **The Legend of Hei (罗小黑战记)** for the kitten’s expressions and everyday gestures, and the **official Luo Xiaohei blind-box figures** for the rounded silhouette and proportions. [Cat Cursor](https://cat-cursor-xi.vercel.app/#sheet) inspired the responsive gestures and the timing of small movements between actions. All rights to the referenced characters and works belong to their respective owners.

The animation timing, poses and expressions were studied using four reference clips generated with **Kling 4.5**. Open a clip in the editor to compare it with the 3D animation frame by frame.

| Reference | Approx. duration |
| --- | --- |
| [A · Waking up and leaping](references/reference-a.mp4) | 30 s |
| [B · Chase and pounce](references/reference-b.mp4) | 30 s |
| [B · White background](references/reference-b-white-4s.mp4) | 4 s |
| [C · A day with Xiaohei](references/reference-c.mp4) | 45 s |

## About

Xiaohei's Garden is an interactive Three.js demo you can play offline.

Xiaohei wanders between a farmhouse, a stone bridge and a lily pond. Watch the light move across the courtyard, offer a toy, or take the lead. The kitten can walk, run, swim and jump. You can also pick it up and see it land and return to its activity.

## Run the demo

Each push to `main` runs [the Pages workflow](.github/workflows/pages.yml). It checks the assets and translations, builds both languages, and publishes the contents of `dist/` to GitHub Pages.

Open either `garden-en.html` or `garden-zh.html` in a WebGL 2 browser such as Chrome or Edge. Each file is a complete offline game. Keep the entire `dist/` folder together to use the editor, gallery and guides from Settings.

Use the globe next to **Settings** in the upper-right toolbar to switch between **English** and **中文**. Changing languages keeps your current session. The browser remembers your choice when local storage is available.

**Building from source?** Use Node.js 22.15 or newer and pnpm 11. The tested setup uses Node.js 24 and pnpm 11.25.0. Run these commands at the repository root.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
```

Open one of the following files in `dist/` after the build. Generated files are excluded from Git.

| File | What it opens |
| --- | --- |
| `garden-en.html` | Bilingual game, English by default |
| `garden-zh.html` | Bilingual game, Chinese by default |
| `index.html` | Garden launcher |
| `studio.html` | Keyframe editor and local video comparison |
| `physics.html` | Rig and soft-body inspector |
| `gallery.html` | Clips, comparison views and guides |

For the single game file with English as its default, run `node tools/build.mjs englishGame` after installing dependencies. The build uses the bundled model, motions and Three.js modules. It works without Blender, FFmpeg or the original reference footage.

## Play

Start with **Fetch** in the toy basket. Click a patch of grass a short distance away and wait for the kitten to bring the ball back. You can also drag the ball and flick to throw it farther.

| In the garden | Controls |
| --- | --- |
| Look around | Drag to orbit. Scroll or pinch to zoom. Double-click the kitten for a front view. Press **O** for the whole garden. |
| Follow the seasons | Open **Sky** with **Y**. Seasons, daylight and weather cycle independently. Select **Cycle** to resume a paused row. |
| Style both characters | Open **Settings** and use **Character style** to change Xiaohei and Heixiu together. |
| Guide the kitten | Open **Settings** with **T** and choose **Take control**. Use **WASD**, the arrow keys, the touch joystick or click the ground. Hold **Shift** to run. |
| Move and rest | **Space** jumps or paddles, **F** pounces, **R** rolls, **C** sits, **X** lies down and **Z** sleeps. |
| Change expressions | Open **Faces** with **B**. Try **Starry** or **Happy**. Press **0** to reset. |
| Pick up or pet | In manual mode press **G** to switch tools. Drag the kitten upward and release to set it down. |

Each visit starts in **Free roam**. Enable **Thought bubbles** in Settings to see mood and activity hints. To record a session, choose **Start recording** in Settings. The file stores inputs and replay data. Motion and replay files work in both languages.

On desktop, depth of field is on by default. Focus follows Xiaohei and the background sharpens as you zoom out to the full garden. Turn it off under **Settings → Graphics → Depth of field**. Changing graphics presets preserves your choice. Handheld mode keeps the entire scene in focus.

## Cat antics

In the garden, choose **Settings → Take control**, then **More → Cat antics**. Try 16 actions, including washing with both paws, scratching an ear, stalking, swatting, hopping sideways and sitting up for a hug. In the studio, open **Library → Cat antics** to loop, edit and save the same clips.

Let a ball, a rattle or a piece of crumpled paper come to rest within paw's reach. Choose **Rapid swats** to watch Xiaohei strike with the left paw, follow with the right and finish with a gentle press. A toy rolls away only when a paw touches it.

- Open `studio.html#garden-swat` to watch alternating swats at **0.5×**. Inspired by Left paw and Right paw in [Cat Cursor](https://cat-cursor-xi.vercel.app/#sheet), the kitten shifts onto the supporting paw, draws the other elbow back and turns the wrist to strike. Pause at frames 13 and 17 for the left paw, then 30 and 34 for the right. Select a front paw to edit its **Swat wind-up** separately.
- Open `studio.html#garden-ask-hug` and orbit to the side at frame 69. Compare how the hind legs take the weight and the forepaws curl toward the chest with [a real cat sitting up](https://littlebuddythecat.com/tag/begging-paws/).

## Inspect a gait

In `studio.html`, open **Library → Skeleton and gaits** and choose a walk, run, stroll, jump, stretch or swim. Press **B** to toggle the skeleton and **H** to toggle handles. Green circles mark the targets of supporting paws. Open `studio.html#garden-walk` or `studio.html#garden-run` to watch the weight shift and tail movement at **0.25×**. The studio and garden share the same source clips. In the garden the pose also responds to turns and terrain.

## Source and checks

- `apps/` contains the garden, launcher and animation tools.
- `packages/` contains the animation sampler, character rig, physics and shared platform code.
- `assets/` holds the neutral model, editable motion clips and UI artwork. `vendor/three/` includes the [Three.js license](vendor/three/THREE-LICENSE).
- `tools/` builds the offline pages. `tests/` covers the code and browser interactions.

Run `pnpm test` for the default checks, `pnpm lint` for linting, or `pnpm run test:browser` for browser tests. Browser checks require an installed Chrome browser with WebGL 2.

After editing a draft in `tools/motion/`, run `node tools/motion/drafts.mjs 连环拍 --write` to regenerate the swat clip. This overwrites the selected JSON file. After changing the rig or skin, run `node tests/physics/library.mjs --substeps 行走 疾跑 游泳 连环拍 讨抱` to check the walk, run, swim, swats and hug for intersections, inverted cells and volume changes at every physics step. Omit the clip names to check the whole library.

Build reports, captures and caches default to `../kitten-local/artifacts/`. Set `KITTEN_ARTIFACTS` to change that location. The editor can load local video directly. Set `KITTEN_REFERENCES` to a compatible external reference directory **before building** only if you want to embed its comparison frames in the editor. The four MP4s in `references/` are optional and are kept separate from the HTML.

### Measuring the same action across builds

Keep the earlier `garden-zh.html` outside `dist/` and build the new version with `pnpm build`. Run each comparison separately on an idle machine. Both builds must include the selected action.

```sh
node tests/render/frames/character.mjs --baseline ../garden-before.html --act 连环拍
node tests/render/frames/environment.mjs --baseline ../garden-before.html
```

The first command measures CPU time per draw, including work by the pose workers. It plays the entire rapid swat sequence on the bridge. Omit `--act 连环拍` for the navigation and jumping route. The second command compares draw calls, triangle counts and images at ten viewpoints. Use `pnpm run test:performance` for live frame timings.

Both commands use each build’s default depth of field. Add `--no-lens` to match an older build that lacks this effect. To compare the current build with the effect on and off, run `node tests/render/frames/environment.mjs --lens`.

## License

The project code is available under the [MIT License](LICENSE). The referenced characters, artwork, videos and third-party components remain subject to their respective rights and licenses.

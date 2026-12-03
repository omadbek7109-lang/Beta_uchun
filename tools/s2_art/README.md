# DAMEO Pass Season 02 "Winter City" art

Made from the owner's GPT sheets (transparent PNG, 4 items per sheet) and two board pictures.

- `cut_sheets.py` — cuts each sheet into separate items (alpha components), then alpha clean-up (faint haze removed),
  frame holes + `FRAME_FIT` / hole masks for the four avatar frames. Output → `public/pass/s2-*.webp`.
- `boards.py` — the two boards (Winter Castle, Wooden Frost): GrabCut removes the scenery, the frame keeps a transparent
  opening, light / dark square textures are cut from the art (`public/boards/s2-*`), prints `fi` and the square colours.
- Stone king faces (`public/stones/s2-ice-wk/bk.webp`): the top of each ice puck unwarped to a circle; men use colours.
- Landscapes → `s2-banner.webp` (Pass banner) and portrait profile backgrounds `s2-bg-{night,castle,aurora}.webp`.

Rewards: `src/services/pass/core.ts` (DEFAULT_REWARDS), items: `src/services/passS2.ts`.

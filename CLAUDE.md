# Firecast TV player (Cast receiver)

This is the custom Google Cast Web Receiver (CAF v3) for **jared5800/firecast**. That repo's CLAUDE.md has the full project context.

- It's hosted on **GitHub Pages** from `main` at `https://jared5800.github.io/firecast-receiver/`. A push goes live in about a minute.
- The Cast app ID is **EF504F3C**. To test, disconnect from the TV and cast again so it reloads the page.
- Bump `data-version` on `<html>` in `index.html` with each change, so you can confirm the new version loaded.

## Files

- `index.html`: the page.
  - It holds our own `<video id="video">` (not `<cast-media-player>`, so none of Google's UI shows), the `#subs` overlay, the branded start screen `#brand` (gradient plus `logo.svg`, shown until playback starts), the playback overlay `#osd` (title, orange gradient seek bar, times, play/pause icon) and the orange spinner `#spin`.
  - Brand colors: navy `#0B1440`/`#080E34`, purple `#6A16C9`/`#5416B4`, orange gradient `#FFC233` to `#FF6A00`.
- `receiver.js`
  - It sets `setMediaElement` on our video and handles the LOAD and EDIT_TRACKS_INFO interceptors.
  - It hides native subtitle rendering when the active track is one of ours (URL contains `:47811/s/`).
  - It fetches VTT, renders every 80 ms, applies offset and style live from namespace messages, drives the overlay and start screen, and sends logs back to the phone.
- `subs.js`: VTT parsing and cue HTML. The crisp outline is a ring of hard 0-blur text shadows. `css(style, screenH)` builds the subtitle styles, and `FONTS` lists the fonts.
- `tests/`: run `node --test tests/*.test.js`.

## TV browser limits (important)

The TV's browser is old.
- **CSS `mask-image` doesn't work**: it draws a hard-edged solid block. Use plain `linear-gradient` and `radial-gradient` backgrounds only.
- Avoid modern JS syntax (`?.`, `??`, class fields and similar). A browser preview is not proof; confirm on the TV, where the user sends photos.

The pause overlay is a navy fade from the bottom with its midpoint at the seek bar, plus a soft purple radial glow from the bottom-right at about 0.5 alpha. Subtitles move up to `26vh` while the overlay shows.

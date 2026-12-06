# Firecast TV player

Custom Google Cast Web Receiver for [Firecast](https://github.com/jared5800/firecast) (app ID `5D13B34B`).
Plays media like Google's Default Media Receiver, but draws subtitles itself: crisp outlines of any
thickness, letter/line spacing, bundled fonts. Style and sync changes arrive live from the phone over
`urn:x-cast:com.jared.firecast`, and player errors are sent back to the phone's debug log.

Served by GitHub Pages at https://jared5800.github.io/firecast-receiver/ — `index.html`, `receiver.js`, `subs.js`.
Tests: `node --test tests/`

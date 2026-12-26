# Spawn Bookings (Valenced plugin)

Redraws spawn booking messages as a clean timetable. Only changes what you see; the stored message is untouched and nothing is sent.

- `js/parser.ts`: reads the bot's embed (Discord `<t:…>` timestamps) into days and bookings
- `js/format.ts`: the layout. Change the look here
- `js/convert.ts`: swaps the embed on a copy of the message
- `js/index.ts`: hooks `RowManager.generate`, falls back to the original on any error
- `js/settings.tsx`: settings and "Copy debug info"

To build with the official tools, put this folder in `plugins/` of https://github.com/Valenced/valenced-plugin-template and run `bun install && bun run build gnomprona-bookings`.

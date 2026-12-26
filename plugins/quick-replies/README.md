# Quick Replies (Valenced plugin)

A button by the chat box that opens ready-made replies. Tapping one fills the chat box; it never sends by itself.

- `js/shared.ts`: the default replies
- `js/ticket.ts`: works out who opened the ticket, and what counts as a license key
- `js/fill.ts`: fills in placeholders and the chat box
- `js/sheet.tsx`, `js/index.tsx`: the menu and its button
- `js/settings.tsx`: editing replies

To build, put this folder in `plugins/` of https://github.com/Valenced/valenced-plugin-template and run `bun install && bun run build quick-replies`.

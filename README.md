# Valenced plugins

Plugins for [Valenced](https://valenced.app), a modded Discord app for phones.

Add this link in **Settings > Valenced > Plugins**, in the repository settings:

```
https://raw.githubusercontent.com/Sheltz20/valenced-plugins/main/index.json
```

| Plugin | What it does |
| --- | --- |
| Spawn Bookings | Shows Tibia spawn booking messages as a clean timetable with free slots |
| Quick Book | Books a hunt again in a few taps, shows your bookings, finds free spawns and reminds you to book |
| Quick Replies | Ready-made replies for support tickets, with the customer tagged |
| Translate+ (fixed) | [Desom-fu's Translate+](https://github.com/Desom-fu/valenced-plugins) with a redraw fix and one chat bar button |

## Changing a plugin

1. Edit the code in `plugins/` and raise `version` in its `manifest.json`
2. Run `python3 tools/publish.py`
3. Commit and push. The update then shows up in Valenced

## Licence

GPL-3.0. Translate+ is by Desom-fu and bleelblep; its source, notices and the changes made here are in `translate-plus/`.

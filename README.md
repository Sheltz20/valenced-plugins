# Tibia Spawn Booking

Two plugins for [Valenced](https://valenced.app), a modded Discord app for phones. They work with servers where a bot takes spawn bookings through `/book`.

| Plugin | What it does |
| --- | --- |
| Quick Book | Books a hunt again in a few taps, shows your bookings, finds free spawns and reminds you to book |
| Spawn Bookings | Shows booking messages as a clean timetable with the free slots |

## Install

1. In Discord, go to **Settings > Valenced > Plugins** and tap the cog at the top
2. Paste this under **Repository URL** and tap **Add repository**:

   ```
   https://raw.githubusercontent.com/Sheltz20/valenced-plugins/main/index.json
   ```

3. Go back, tap **+**, and install the plugins you want
4. Restart Discord
5. For Quick Book, send one normal `/book`. It's saved, and a button appears by the chat box

Modded Discord apps are against Discord's terms, so using one is at your own risk.

## Changing a plugin

1. Edit the code in `plugins/` and raise `version` in its `manifest.json`
2. Run `python3 tools/publish.py`
3. Commit and push. The update then shows up in Valenced

## Licence

GPL-3.0

# Tibia Spawn Booking

**Quick Book** is a plugin for [Valenced](https://valenced.app), a modded Discord app for phones. It works with servers where a bot takes spawn bookings through `/book`.

- Books your hunts in a few taps, with the times already filled in
- Shows everything you have booked
- Finds free spawns, now or at another time, and books the one you tap
- Reminds you when a slot can be booked and you haven't yet
- Shows booking messages as a clean timetable with the free slots

## Install

1. In Discord, go to **Settings > Valenced > Plugins** and tap the cog at the top
2. Paste this under **Repository URL** and tap **Add repository**:

   ```
   https://raw.githubusercontent.com/Sheltz20/valenced-plugins/main/index.json
   ```

3. Go back, tap **+**, and install **Quick Book**
4. Restart Discord
5. It then asks for your character, spawns and times. Nothing is booked during setup

Modded Discord apps are against Discord's terms, so using one is at your own risk.

## Making changes

1. Edit the code in `plugins/` and raise `version` in its `manifest.json`
2. Run `python3 tools/publish.py`
3. Commit and push. The update then shows up in Valenced

## Licence

GPL-3.0

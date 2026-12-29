# Test checklist

[← Back to the README](../README.md)

## Automated checks (before every release)

```bash
npm run check
```

This runs `npm audit` (known vulnerabilities / CVEs), lint, the unit tests and a smoke test against the installed Homebridge version with simulated devices.
Also run the smoke test against the **latest** Homebridge release:

```bash
npm view homebridge version          # latest release
npm install --no-save homebridge@latest && npm run smoke
npm install                          # back to the pinned version
```

GitHub runs these checks automatically: CI on every push (Node 22/24/26, Homebridge 1.x, pinned and latest) and the *Compatibility & CVE check* weekly and on dependency changes (homebridge@latest and @beta).

## Manual tests with real devices

Unit and smoke tests cover the protocol handling without a device.
The following checklist covers what can only be verified with real hardware.

## Test devices

| Device | Protocol(s) to test |
| --- | --- |
| Denon Home 150 | HEOS CLI |
| Denon Home 250 | HEOS CLI |
| Denon Home Amp | Hybrid, AVR Control, HEOS CLI |
| Marantz Cinema 60 | Hybrid, AVR Control, HEOS CLI |

Run Homebridge with debug logging (`homebridge -D` or `npm run watch`) and keep the log open while testing.

## 1. Discovery

- [x] Every device is listed in the log with the correct name, model, serial number and IP address.
- [x] The listed supported modes are plausible (Denon Home 150 / 250: `HEOSCLI`; Home Amp and Cinema 60: `AVRCONTROL, HEOSCLI`).
- [x] Fresh settings form (2.2.0): *Device Discovery* is off, *Add Discovered Devices Automatically* and *Excluded Devices* are hidden; switching on Device Discovery shows *Add Discovered Devices Automatically*, switching that on shows *Excluded Devices* (2.2.0-beta.1).
- [x] With Device Discovery off, manually configured devices start normally and the log shows no device overview (2.2.0-beta.1).
- [x] `"deviceDiscovery": false` with `"autoAddDiscoveredDevices": true`: warning in the log, no device is added automatically (2.2.0-beta.1).
- [x] Switching off Device Discovery in the settings form and saving removes *Add Discovered Devices Automatically* and *Excluded Devices* from the configuration (expected, documented; 2.2.0-beta.1).

## Settings page (device overview)

- [x] *Plugin Config* opens on the *Settings* tab (form as before, no search). Opening *Devices in the network* starts the search; the list fills within about 10 seconds with every device (name, model, IP address, serial number, protocol, status) (2.2.0-beta.2).
- [x] Statuses match the device overview in the Homebridge log (added automatically, set up manually, excluded, not added) (2.2.0-beta.2).
- [x] **Edit** on an automatically added device: switches to *Settings*, entry under *Devices (manual setup)* with name, serial number, IP and protocol; after changing the protocol and saving, the device uses the new protocol and stays paired in the Home app (2.2.0-beta.2).
- [x] **Exclude** / **Include again** change *Excluded Devices*; after saving, the device is no longer added / added again (2.2.0-beta.2).
- [x] Fresh installation: found devices show *not added* and **Set up**; saving works without "Config Validation Failed" (2.2.0-beta.2).
- [x] German UI language: overview in German; **Search again** repeats the search (2.2.0-beta.2).
- [x] New look (3.0.0-beta.1 to beta.3, light and dark mode, phone): cards with icon, status colour and summary line in the light and dark mode of the Homebridge UI and on a phone; *Edit*, *Exclude*, *Include again*, *Search again* and *Save* work as before. (Checked with example devices in Homebridge UI 5.31.0.)
- [x] Devices tab: **Edit** on a device set up manually opens its existing entry; after a changed IP address, **Use address** and *Save* take the new address into the configuration (3.1.0-beta.1).
- [x] New settings tab (3.0.0-beta.3): the existing configuration is shown completely; changing a device (protocol, volume limit, when switching on, own list of inputs) and saving changes exactly these options in `config.json`; the child bridge (`_bridge`) stays.
- [x] Settings tab: adding a device by hand; missing or wrong entries are marked and *Save* is disabled until they are complete; *Discard*, *Remove device*.
- [x] Settings tab: *Exclude device* by serial number (3.0.0-beta.3).
- [ ] Settings tab: *Include again*; switching off *Device discovery* hides both parts and keeps the list of excluded devices.
- [x] Switching to the *Settings* tab and back while the search is running: the progress line continues (3.0.0-rc.2, Safari; it stopped there in 3.0.0-rc.1).
- [x] Homebridge UI log: no errors of the settings page (`[@tplnet/homebridge-heos-multiroom-audio]`) (2.2.0-beta.2).

## 2. Automatic setup

- [x] With `autoAddDiscoveredDevices` enabled, every discovered device is added with its HEOS name (log: `Automatically adding discovered device …`).
- [x] Cinema 60 is added as `HYBRID`, the Denon Home 150 / 250 as `HEOSCLI` (the Home Amp is configured manually with `HEOSCLI`).
- [x] Manually configured devices keep their manual settings (log: `… is configured manually. Using the manual configuration.`).
- [x] Devices in `excludedSerialNumbers` are not added (2.2.0-beta.1).
- [x] Moving a device from automatic to manual configuration keeps it paired in the Home app (Denon Home 150, 1.5.0).

## 3. Startup

- [x] All configured devices start without errors.
- [x] Manufacturer, model and firmware version are shown in the accessory details in the Home app (Cinema 60, 1.5.1-beta.5).
- [x] A device configured with a protocol it doesn't support (e.g. `AVRCONTROL` on a Denon Home 150) starts with the supported protocol and a warning in the log asks to change *Control Protocol*; the other devices still work (2.2.0).
- [x] A device with an unknown `controlProtocol` value is reported in the log and skipped. The settings form and the plugin's JSON Config only allow the known values, so this is covered by the unit test `test/unit/unknownProtocol.test.js` instead of a manual test.
- [x] Homebridge starts while one device is unplugged, and that device shows *No Response*; the other devices start normally and keep their ports; after plugging it in the device works again without restart (Denon Home 150, 2.0.1-beta.2). 2.0.1-beta.3: one warning instead of an error at every query (only when the Home app queries the device); after plugging it in the inputs are read without restart (✅ Denon Home 150, 2.0.1-beta.6).
- [x] A device unplugged while Homebridge is running: the dead connection is dropped after the first unanswered command, one warning *not reachable* and no errors, switching in the Home app shows *No Response* (the very first switch may still be taken over), after plugging it in *reachable again* without restart (✅ Denon Home 150, 2.2.4-beta.4).
- [x] AVR Control: an input changed with the receiver's remote right after switching on in the Home app reaches the Home app; lines that arrive while a command waits for its answer are handled (✅ Cinema 60, 2.2.4-beta.5).

## 4. Controls (per device)

| Check | Home 150 | Home 250 | Home Amp | Cinema 60 |
| --- | :-: | :-: | :-: | :-: |
| Switch on with nothing to resume (e.g. ended Spotify session): first HEOS favorite starts | ✅ | ☐ | ✅ | – |
| Switch on resumes a radio station that needs a few seconds to buffer (no favorite) | ✅ | ✅ | ☐ | – |
| Hybrid: switched on from standby, the last radio station continues (not favorite 1), also if it takes about 15 seconds (3.1.1-beta.2) | – | – | ✅ | ☐ |
| Hybrid: switched off again while the device is still starting the music: back in standby after a few seconds, no music (3.1.1-beta.4) | – | – | ✅ | ☐ |
| Tile doesn't jump back after switching on / off (1.2.2) | ✅ | ✅ | ☐ | ✅ |
| Power on / off from the Home app | ✅ (Office, Kids Room; resumes Spotify) | ✅ | ☐ | ✅ |
| Power state updates when changed on the device / in the HEOS app | ✅ (pause shows *Off*) | ✅ | ✅ | ✅ |
| Volume changed on the device / in the HEOS app is shown in apps that show all accessory settings (Eve, Controller for HomeKit; the Home app has no volume slider) | ☐ | ☐ | ☐ | ☐ |
| Remote: volume buttons (`volumeStepSize`) | ✅ | ✅ | ✅ | ✅ |
| One tile per device in the Home app, volume via the Control Center remote (1.2.5) | ✅ | ☐ | ☐ | ☐ |
| Volume limit: 100 % in Home = limit on device | ✅ | ☐ | ☐ | ☐ |
| Volume limit 0 keeps the device silent | ☐ | ☐ | ☐ | ☐ |
| Mute / unmute | ✅ | ✅ | ✅ | ✅ |
| Switch input from the Home app | – | – | ☐ | ✅ |
| Input changed on the receiver shows up in Home (Hybrid, 1.5.1-beta.7) | – | – | ☐ | ✅ (1.5.1-beta.7) |
| Input changed in the HEOS app shows up in Home | – | – | ☐ | ✅ (1.5.1-beta.8) |
| Streaming source (Spotify / AirPlay) is shown as current input | ☐ | ☐ | ✅ (2.0.0) | ✅ (1.5.1-beta.8) |
| Speaker icon (Home 150 / 250) or receiver icon (Home Amp, AV receiver) instead of the TV icon in Apple Home; power, inputs and the Control Center remote (volume, play / pause, skip) still work (3.1.0-beta.2) | ✅ | ✅ | ✅ | ✅ |
| Changed IP address with *Device Discovery* on: the plugin uses the new address after the next search (within about 2 minutes), note in the log (3.1.0-beta.1) | ✅ | ☐ | ☐ | ☐ |
| Radio station added by its stream address: shown as *Internet Radio*, no error in the log (3.0.1-beta.1) | ☐ | ☐ | ✅ | ☐ |
| Remote: play / pause | ✅ | ✅ | ✅ | ✅ |
| Remote: next / previous track (radio / input: info in the log, 1.5.1-beta.7) | ✅ | ✅ | ✅ | ✅ |
| Hybrid: switching off = real standby, switching on wakes the device (Home Amp, 2.0.1-beta.1) | – | – | ✅ | ✅ |
| Hybrid: switching on continues the last music source (radio), or starts the favorite if it can't be resumed (ended Spotify session) (2.0.1-beta.2) | – | – | ✅ | ✅ (2.0.1-beta.5) |
| Hybrid: receiver last set to an input with its own remote (Apple TV) only switches on, no music (2.0.1-beta.5: input read via AVR Control `SI?`) | – | – | – | ✅ |
| Hybrid: the Home app shows the receiver's real input (Apple TV), not the last HEOS source (TuneIn) (2.0.1-beta.6) | – | – | – | ✅ |
| Hybrid: starting music in the HEOS app wakes the device from standby, the tile switches to *On* (2.0.1-beta.2) | – | – | ✅ | ☐ |
| Hybrid: the device's automatic standby after a pause switches the tile to *Off* (Home Amp: within an hour) (2.0.1-beta.2) | – | – | ✅ | ☐ |
| Hybrid: the tile stays *On* while paused (automations bound to the tile keep running) (2.0.1-beta.2) | – | – | ✅ | ☐ |
| Switch on after the device was idle for days: favorite starts with the first press (2.0.1-beta.1: checked and retried once) | ☐ | ☐ | ☐ (2.0.0: first start failed silently, second worked) | – |

Results without a version were checked with 1.5.1-beta.5 (Homebridge 2.5.0). The Home 150 / 250 have only AUX In, so switching inputs is not tested there.

Inputs are read from the device (log: `Inputs reported by the device: …`). Verified with plugin 1.0.0-beta.1-tplnet.7 on all test devices:

- Denon Home Amp: TV, Optical In, Line In
- Denon Home 150 / 250: AUX In
- Marantz Cinema 60: the sources enabled on the receiver (Switch, Switch 2, Apple TV, AUX2)

Note: HEOS player ids can be negative (Dining Room, Garage, Kids Room). Control of "Kids Room" (negative id) verified with tplnet.7.

### Quick Select switches (HEOS CLI and Hybrid)

- [x] The tab *Switches* (up to beta.3: *Quick Selects*) lists the devices with their Quick Selects; switches can be turned on, renamed and saved.
- [x] After a restart the switches appear at the device in Apple Home without adding it again; *Show as Separate Tiles* gives each of them a tile (3.2.0-beta.3, Denon Home 150).
- [x] *On* plays the right Quick Select: radio station and Spotify; the switch stays on when Spotify plays the next song (3.2.0-beta.3, Denon Home 150).
- [x] *On* from standby (Hybrid): music after about 15 seconds; *Off* puts the device back in standby (3.2.0-beta.3, Denon Home Amp).
- [x] *Off* switches the device off; choosing another source switches the switch off (3.2.0-beta.3).
- [x] Changed names of switches and of a device set up manually appear in the Home app by themselves after the restart, the device stays paired (3.2.0-beta.3, Denon Home 250).
- [x] Siri understands the name of the switch (3.2.0-beta.3).
- [x] The switch works in a scene, together with a light (3.2.0-beta.3).
- [x] The switches still work after the update to 3.2.0-beta.4 (shared code with the favorite switches) (Denon Home 150).

### Favorite switches (HEOS CLI and Hybrid)

- [x] *Add favorite* on the tab *Switches* lists the favorites; switches can be added and saved, a name that is already taken is recognised (3.2.0-beta.4).
- [x] *On* plays a station with its own address; *Off* switches the device off (3.2.0-beta.4, Denon Home 150).
- [x] *On* plays a TuneIn station (3.2.0 betas, Denon Home 150).
- [x] The same station as Quick Select: both switches are on, *Off* switches both off (3.2.0-beta.4, Denon Home 150).
- [x] *On* from standby (Hybrid) (3.2.0 betas, Denon Home Amp).
- [x] The switch goes on when the station is started in the HEOS app, and off when something else is played (3.2.0 betas).
- [x] After sorting the favorites in the HEOS app, the switch still plays its station (3.2.0 betas).
- [x] A station removed from the favorites: the switch goes off again after a moment and starts nothing (3.2.0-beta.6).
- [ ] A device that isn't signed in to the HEOS account: hint on the tab *Switches*.

## 5. Robustness

- [x] Unplug a device for a minute and plug it back in. It becomes responsive again without restarting Homebridge (Denon Home 150, 1.5.1-beta.5).
- [x] Restart the router / Wi-Fi. All devices reconnect (2.2.1).
- [x] Rapidly press the volume buttons of the remote and play/pause several times. Homebridge must not crash (checked in everyday use, 2.2.0).
- [x] Control the same device from the HEOS app while the Home app is open. States stay in sync (Home 150 / 250: start / stop, 1.5.1-beta.5).
- [x] Leave Homebridge running for 24 h and check the log for errors or warnings (1.5.1, 2026-11-19 to 2026-11-23: no errors or warnings).
- [x] Device discovery is still running after 24 h (no `Device discovery stopped` without a following restart). With `autoAddDiscoveredDevices`, a speaker switched on hours after the Homebridge start is added. (2.2.1: Denon Home 150 unplugged before a restart, plugged in after about 5 h, added automatically.)
- [x] A speaker switched on while Homebridge is running (discovery adds it right after it starts) gets its inputs within a few minutes without the Home app: log `Inputs reported by the device: … (read later, they couldn't be read at startup).` (✅ Denon Home 150, 2.2.2-beta.1: read 30 s after it was added).

## 6. Adding to the Home app

- [x] Every device can be added with **+ → Add Accessory → More options…** and the setup code from the log (2.2.0).
- [x] A device can be added by scanning its QR code in the Homebridge UI (*Plugins* → ⋮ → *External Accessories*) with the Home app (Denon Home 150, 2.2.2).
- [x] The pairing survives a Homebridge restart and a plugin update.
- [x] Every device keeps its port across restarts (1.3.2: ports sorted by serial number; checked again with 1.5.1 after a full Homebridge restart).

## 7. Homebridge UI

- [x] With the UI language set to Deutsch, the plugin settings form is shown in German (1.2.6).
- [x] Dropdowns in the settings form don't make the form move with the mouse (`orderable: false`).
- [x] The settings form opens and saves without "Config validation failed" (1.3.4).
- [x] Fresh installation (no configuration of this plugin yet): the settings form opens without "Config Validation Failed" and can be saved right away; the saved empty device entry is ignored at startup (no error). A half-filled device entry (e.g. only a name) can't be saved (2.1.1-beta.1; reproduced and checked with Homebridge UI 5.30.1).
- [x] Platform name `HeosMultiroomAudio` (2.0.0-beta.1): a 1.x configuration (`DenonHeosAudio`) keeps working; after changing the name in *JSON Config* of the main menu and *Restart HB Service & UI* there is no warning, the child bridge, ports and Home app pairing stay the same and the settings form shows the configuration again. The plugin's own *JSON Config* doesn't show the old configuration (it offers an empty new one), and right after the update the UI still demands the old name until *Restart HB Service & UI* (cached for up to 24 h) – documented in 2.0.0-beta.2.
- [x] 3.0.0 (3.0.0-beta.3): a configuration with `"platform": "DenonHeosAudio"` is no longer started (Homebridge logs `No plugin was found for the platform "DenonHeosAudio"`, Homebridge and other plugins keep running); after changing the name to `HeosMultiroomAudio` and restarting, the devices work again and keep their pairing in the Home app.
- [x] With the required fields declared as a list (1.5.2-beta.1), the settings form still opens, marks name, serial number, IP address and protocol of a device entry as required and saves without errors; without a name the plugin logs a hint at startup, after saving the log lines carry the name.
- [x] *Plugins* → ⋮ → *Plugin Logs* shows the log of this plugin, also later than right after a restart (name set in the settings, 1.5.1-beta.8).
- [x] A power on favorite that doesn't exist (e.g. 150) is reported as a warning at startup (1.3.4, verified with 1.5.1-beta.5).
- [x] *Power On Quick Select* slot 5 on a Denon Home 150 is reported as missing at startup (the device reports 3 slots) (1.4.0).
- [x] The Quick Select command (`player/play_quickselect`) is accepted by a Denon Home 150 (`result: success`) (1.4.0).
- [x] *Power On Quick Select* on a Denon Home 150: switching on with nothing to resume starts the slot. Hard to trigger on a real speaker (it keeps the last source even after a power cut, and an ended Spotify Connect session is still resumed), so covered by the unit test "HEOS power on with Quick Select" in `test/unit/powerOn.test.js`: the decision when to start it is the same as for the HEOS favorite (tested with real devices), and the real parts are checked above (the speaker accepts `player/play_quickselect`, a missing slot is reported) (2.2.2).
- [x] *Debug log* of one device (2.1.0-beta.1, Home Amp on Hybrid): the option is in the device entry under *Troubleshooting* (German form: *Fehlersuche* → *Debug-Log*); after saving and restarting, commands and answers of that device appear in the normal log and in *Plugin Logs* with `[debug]`, plus protocols, inputs, favorites and Quick Select slots at startup; the other devices log as before; no line every second while music plays; switched off, the `[debug]` lines are gone.

## Reporting

For any failure note: device, protocol, what you did, what you expected, and the debug log around that time.

# Configuration

[← Back to the README](../README.md)

The plugin settings in the Homebridge UI cover everything described here (in English and German). This page explains the control protocols and the setup, and is the reference for all options and for editing `config.json` directly.

- [Choosing a control protocol](#choosing-a-control-protocol)
- [Setup](#setup)
- [Configuration reference](#configuration-reference)
- [Inputs](#inputs)
- [Languages](#languages)
- [Beta versions](#beta-versions)
- [Switching from another package](#switching-from-another-package)

## Choosing a control protocol

| Protocol | Best for | Power button in Home | Play / pause / skip | Volume, mute, inputs |
| --- | --- | --- | --- | --- |
| **HEOS CLI** | Smart speakers (Denon Home 150 / 250 / 350, …) | Starts / stops **playback** | ✅ | ✅ |
| **AVR Control** | Older AV receivers without HEOS | Real power on / standby | ❌ | ✅ |
| **Hybrid** | AV receivers and amplifiers with HEOS (e.g. Marantz Cinema series, Denon AVR-X, Denon Home Amp) | Real power on / standby | ✅ | ✅ |

**What the tile in the Home app means** – important for scenes and automations that follow the device (e.g. switching a subwoofer or a fan with it):

| | HEOS CLI | Hybrid / AVR Control |
| --- | --- | --- |
| Tile *On* | the device is **playing** | the device is **switched on** (also while paused) |
| Pause / stop in the HEOS app | tile goes *Off* | tile stays *On* |
| Device goes to standby by itself (automatic standby) | – | tile goes *Off* |
| Music started in the HEOS / Spotify app wakes the device | tile goes *On* | tile goes *On* |

So with *HEOS CLI* an automation bound to the tile switches off at every pause; with *Hybrid* only when the device really goes to standby.

**Why does "power" mean "playback" with HEOS CLI?** HEOS speakers have no real standby command. The plugin therefore treats "playing" as on and "stopped/paused" as off.
Switching on resumes the last source. If there is nothing to resume (e.g. after the speaker was restarted or a streaming session ended), or playback doesn't start within 8 seconds (25 seconds for a radio station the device is loading), the first HEOS favorite is started, so switching on also works in scenes and automations. You can choose another favorite or turn this off with `powerOnFavorite`. If a device confirms the start but doesn't react at all within about 3 seconds (seen on a Denon Home Amp right after standby), the plugin first starts the last radio station again itself.

What is started when there is nothing to resume, in this order:

1. the **Quick Select** slot of the device, if `powerOnQuickSelect` is set (1–6) – the favorite is then not used,
2. otherwise the **HEOS favorite** `powerOnFavorite` (default: the first favorite),
3. nothing, if both are `0` – a speaker without anything to resume then can't be switched on from Apple Home.

> **Requirement:** at least one favorite in the HEOS app (*Music → Favorites*, e.g. a radio station), or a Quick Select slot stored on the device and set in `powerOnQuickSelect`. Without either, a speaker that has nothing to resume can't be switched on from Apple Home.

**Hybrid** uses AVR Control for power and HEOS CLI for everything else. Pick it whenever discovery reports both protocols and you want real standby.
Switching on wakes the device and then, like HEOS CLI, continues the last music source – or starts the favorite / Quick Select slot if there is nothing to resume (since 2.1.0). If an **input** was the last source (TV, HDMI, optical, line in …), the device is only switched on: a receiver that was last used for TV doesn't start music.

**Wrong protocol?** At startup the plugin checks which protocols the device supports. If the configured one isn't supported (e.g. *Hybrid* on a Denon Home 150), it uses a supported one instead and logs a warning:
`"Office Speaker" doesn't support AVR Control (port 23 closed), so "Hybrid" can't be used. Using "HEOS CLI" instead – please change "Control Protocol" in the plugin settings.`
If a device configured with *HEOS CLI* also supports AVR Control, the log mentions that *Hybrid* is possible. If the device is switched off at startup, the configuration is used unchanged.

## Setup

There are two ways to set up your devices. You can combine them.

| | Automatic | Manual |
| --- | --- | --- |
| Effort | Switch on one option | One entry per device |
| Name in the Home app | Name from the HEOS app | Your choice |
| Control protocol | Chosen automatically (Hybrid if supported) | Your choice |
| Inputs | Read from the device | Read from the device, or your own list |
| Volume limit, step size | Defaults | Fully configurable |
| Device switched on later | Added with the next search (every 2 min) | Always present (shows *No Response* while off) |

**Rule of thumb:** use automatic setup for simple speakers and add AV receivers or amplifiers whose inputs you want to switch manually.
Devices that you configure manually are **never** touched by the automatic setup, even if they are discovered.

### Device overview in the plugin settings

The plugin settings (*Plugins* → ⋮ → *Plugin Config*) have three tabs: **Settings** (opened first, see [Settings tab](#settings-tab)), **Devices in the network** and **Switches** (see [Switches tab](#switches-tab)). When you open the devices tab, it searches the network once for about 10 seconds – also with *Device Discovery* off – and shows a card for every device with its model, control protocol, IP address, serial number and status. The list fills while the search runs; the line above it counts the devices by status. *Search again* repeats the search.

| Status | Meaning | Buttons |
| --- | --- | --- |
| *Added automatically* (green) | found, added by *Add Discovered Devices Automatically* | **Edit**, **Exclude** |
| *Set up manually* (violet) | entry under *Devices set up manually* (orange with *not found* if the search didn't find it) | **Edit**; **Use address** if the device was found at another IP address |
| *Excluded* (grey) | listed under *Excluded Devices* | **Include again**, **Edit** |
| *Not added* (grey) | found, but adding automatically is off | **Set up** |
| *Not reachable* (orange) | answered the search, but neither HEOS CLI nor AVR Control is reachable | – |

- **Edit** / **Set up** takes the device into *Devices set up manually* with its name, serial number, IP address and control protocol and opens it on the *Settings* tab. Change the settings there (e.g. the control protocol) and click **Save**. The device keeps its pairing in the Home app (it is identified by the serial number). Inputs are still read from the device unless you add your own list. For a device that is already set up manually, **Edit** just opens its entry.
- **Use address** takes the new IP address of a device into its entry.
- **Exclude** / **Include again** change the *Excluded Devices* list.
- Nothing is changed before you click **Save**.

### Settings tab

- **General:** name of the plugin in the log, *Device discovery* and *Add discovered devices automatically* (shown while the discovery is on).
- **Devices set up manually:** one card per device. **Edit** opens it: name, IP address, serial number and control protocol, below that *Volume*, *When switching on*, *Inputs* and *Troubleshooting*, which fold and show their current value. **Add device** adds an empty entry – easier with **Edit** or **Set up** on the devices tab, which fill in everything.
- **Excluded devices** (shown while devices are added automatically): **Include again** removes a device from the list, **Exclude device** adds one by its serial number, e.g. a device that is switched off right now. The names of the devices are shown once the devices tab has been opened.
- **Troubleshooting:** console log and its level.
- A red note *Debug log on* on the card of a device reminds you to switch its debug log off again.

Missing or wrong entries are marked at the field. **Save** is only possible when every device is complete.

<img src="images/settings-device.png" width="600" alt="Plugin settings, a device being edited: name, IP address, serial number, control protocol, volume limit and the folded parts When switching on, Inputs and Troubleshooting">

### Switches tab

The tab *Switches* shows every device that is set up (manually or automatically) with *HEOS CLI* or *Hybrid*. Each of its Quick Selects can get a [switch in Apple Home](apple-home.md#quick-select-switches), and so can the [HEOS favorites](apple-home.md#favorite-switches) you choose with **Add favorite**. The Quick Selects and favorites themselves are managed in the HEOS app. Opening the tab searches the network like *Devices in the network*.

<img src="images/settings-switches.png" width="600" alt="Plugin settings, tab Switches: the opened example device Office with its Quick Selects, a HEOS favorite with its name in Apple Home and the list to add further favorites">

### Step 1: Find your devices

In the plugin settings, enable **Device Discovery** (off by default) and restart Homebridge. About 30 seconds after the start, the log shows an **overview of all devices** – the ones found in the network and the manually configured ones – and whether they were added:

```
[Platform] Device overview: 4 found in the network, 2 added automatically, 1 added manually, 1 not added.
[Platform] Name          Model              IP address     Serial number  Protocol  Status
[Platform] Dining Room   Denon Home 250     192.168.1.120  BMC012345678   HEOSCLI   added manually
[Platform] Office        Denon Home 150     192.168.1.112  BLT012345678   HEOSCLI   added automatically
[Platform] Patio Music   Denon Home Amp     192.168.1.149  DCPZ012345678  HYBRID    added automatically
[Platform] Receiver      Marantz CINEMA 60  192.168.1.146  MBZM012345678  HYBRID    not added (excluded)
```

Possible states: *added automatically*, *added manually* (with *not found in the network* if the discovery didn't find a configured device), *not added* with the reason (*automatic adding disabled*, *excluded*, *not reachable*, *no supported protocol*). If a device is found later, an updated overview follows. The supported control protocols of each device (e.g. `AVRCONTROL, HEOSCLI`) are listed in the debug log.

> Make sure Homebridge's log level is at least *info*. Discovery uses SSDP/UPnP and only asks for HEOS devices (search target `urn:schemas-denon-com:device:ACT-Denon:1`), so other devices in your network are not contacted. Homebridge and the devices must be in the same network (no VLAN or guest network separation).

### Step 2: Give the devices a fixed IP address

The plugin connects to the device's IP address. Reserve the address in your router so it doesn't change. Most routers call this a *DHCP reservation*, *static lease* or *fixed IP address*: open the router's web interface, find the list of connected devices and choose the option to always assign the same address to the speaker. The router's manual describes the exact steps.
With *Device Discovery* on, the plugin follows a changed address: when a device no longer answers at the known address and the search (every 2 minutes) finds its serial number at another one, the plugin uses the new address and notes it in the log. This also applies to devices set up manually. The configuration isn't changed by this: to save the new address, click **Use address** on the tab *Devices in the network* of the plugin settings, then **Save**. A reservation is still recommended, as the device shows *No Response* until the search has found it.

### Step 3a: Automatic setup

Enable **Add Discovered Devices Automatically** in the plugin settings (or set `"autoAddDiscoveredDevices": true`) and restart Homebridge. The option is only shown while **Device Discovery** is on, and **Excluded Devices** only while both are on: adding devices automatically needs the discovery. If you switch off Device Discovery, adding automatically is switched off as well; the list of excluded devices is kept. Each discovered device is added with:

- the **name** from the HEOS app (e.g. *Patio Music*),
- the **control protocol** `HYBRID` if the device supports both protocols, otherwise `HEOSCLI`,
- the inputs reported by the device,
- default settings (volume step 2, no volume limit, first HEOS favorite when switching on without a source).

The log confirms every device: `Automatically adding discovered device 'Patio Music' (HYBRID, 192.168.1.149).`

To leave out a device, use **Exclude** on the devices tab, or **Exclude device** on the settings tab (`excludedSerialNumbers`).

Discovery keeps running in the background and searches for HEOS devices every 2 minutes, so a device that is switched on later is added with the next search. If the discovery fails (for example after a network change), it restarts automatically after 1 to 30 minutes.

### Step 3b: Manual setup

Use **Set up** or **Edit** in the [device overview](#device-overview-in-the-plugin-settings), **Add device** on the [settings tab](#settings-tab), or edit `config.json`:

```json
{
  "platform": "HeosMultiroomAudio",
  "deviceDiscovery": true,
  "autoAddDiscoveredDevices": true,
  "excludedSerialNumbers": ["BLT01234567890"],
  "devices": [
    {
      "name": "Cinema",
      "serialNumber": "MBZM012345678",
      "ip": "192.168.1.146",
      "controlProtocol": "HYBRID",
      "volumeLimitEnabled": true,
      "volumeLimit": 70,
      "inputs": [
        { "inputID": "tvaudio", "name": "TV" },
        { "inputID": "game", "name": "PlayStation" },
        { "inputID": "mediaplayer", "name": "Apple TV" }
      ]
    }
  ]
}
```

In this example *Cinema* uses the manual configuration, all other discovered devices are added automatically, and the device with the serial number `BLT01234567890` is skipped.

Restart Homebridge afterwards.

> **Switching a device from automatic to manual keeps it in the Home app.** The accessory is identified by the serial number, so you don't have to add it again.

### Step 4: Add the devices to the Home app

See [Apple Home](apple-home.md).

## Configuration reference

| Option | Required | Default | Description |
| --- | --- | --- | --- |
| `name` | no | `HEOS Multiroom-Audio` | Name of the plugin in the Homebridge log. The Homebridge UI shows the log of this plugin (*Plugins* → ⋮ → *Plugin Logs*) only with a name set. |
| `deviceDiscovery` | no | `false` | Searches the network for Denon / Marantz devices and logs the device overview. Needed for `autoAddDiscoveredDevices`; manually configured devices work without it. |
| `autoAddDiscoveredDevices` | no | `false` | Adds every discovered device automatically (see [automatic setup](#step-3a-automatic-setup)). Manually configured devices are not affected. Only works with device discovery: with `"deviceDiscovery": false` it is ignored (warning in the log); without a `deviceDiscovery` entry the discovery runs. |
| `excludedSerialNumbers` | no | `[]` | Serial numbers of discovered devices that should not be added automatically. |
| `devices[].name` | yes | | Name shown in the Home app. |
| `devices[].serialNumber` | yes | | Serial number of the device (type label of the device, or the device overview of the discovery). |
| `devices[].ip` | yes | | IPv4 address of the device, best reserved in the router (see [Step 2](#step-2-give-the-devices-a-fixed-ip-address)). |
| `devices[].controlProtocol` | yes | | `HEOSCLI`, `AVRCONTROL` or `HYBRID` (see [above](#choosing-a-control-protocol)). |
| `devices[].volumeLimitEnabled` | no | `false` | Enables the volume limit. |
| `devices[].volumeLimit` | no | `99` | 0–99. With a limit, 100 % in the Home app equals this value on the device. |
| `devices[].volumeStepSize` | no | `2` | 1–10. Volume change per press of the volume buttons in the Remote. |
| `devices[].powerOnFavorite` | no | `1` | HEOS CLI and Hybrid: HEOS favorite that is started when the device is switched on but has nothing to resume (position in the favorite list of the HEOS app, *Music → Favorites*: 1 = first, up to 200; 0 = disabled). The favorite must exist in the HEOS app. Also used for automatically added devices. Not used while `powerOnQuickSelect` is set. |
| `devices[].powerOnQuickSelect` | no | `0` | HEOS CLI and Hybrid: Quick Select slot of the device (the numbered buttons, e.g. 1–3 on a Denon Home 150, 1–6 on a Denon Home 300) that is started instead of the HEOS favorite when the device has nothing to resume. 0 = use the HEOS favorite. Takes precedence over `powerOnFavorite`. |
| `devices[].debug` | no | `false` | Debug log of this device: writes all commands and answers (HEOS and AVR Control) and what the device reports at startup (protocols, inputs, favorites, Quick Select slots) to the normal log, marked with `[debug]`. The Debug Mode of Homebridge or the child bridge isn't needed. In the plugin settings under *Troubleshooting* of the device. Switch it off when you are done. See [Debug log](troubleshooting.md#debug-log). |
| `devices[].inputs` | no | `[]` | Inputs to show in the Home app, see [Inputs](#inputs). |
| `devices[].inputs[].inputID` | yes | | Input ID (depends on the protocol, see below). Entries without input ID or name are ignored. |
| `devices[].inputs[].name` | yes | | Name shown in the Home app. |
| `devices[].inputs[].showInList` | no | `true` | Hide the input from the input list without removing it. |
| `quickSelectSwitches` | no | `[]` | [Switches in Apple Home](apple-home.md#quick-select-switches) that play one Quick Select of a device (HEOS CLI and Hybrid). Set up on the tab *Switches* of the plugin settings. |
| `quickSelectSwitches[].serialNumber` | yes | | Serial number of the device, also of an automatically added one. |
| `quickSelectSwitches[].slot` | yes | | Number of the Quick Select, 1–6 (depends on the model, e.g. 1–3 on a Denon Home 150). |
| `quickSelectSwitches[].name` | no | device name and number | Name of the switch in Apple Home. |
| `favoriteSwitches` | no | `[]` | [Switches in Apple Home](apple-home.md#favorite-switches) that play a HEOS favorite on a device (HEOS CLI and Hybrid). Set up on the tab *Switches* of the plugin settings. |
| `favoriteSwitches[].serialNumber` | yes | | Serial number of the device, also of an automatically added one. |
| `favoriteSwitches[].station` | yes | | Station id or address of the favorite, as reported by the device. |
| `favoriteSwitches[].stationName` | no | | Name of the station, for the log and if its address changes. |
| `favoriteSwitches[].name` | no | station and device name | Name of the switch in Apple Home. |
| `consoleLogEnabled` | no | `false` | Writes the plugin log directly to the console (debugging only). |
| `consoleLogLevel` | no | `debug` | Log level for the console log. |

`devices` lists the manually configured devices. Each serial number may only appear once.

A misconfigured device (unknown protocol, invalid volume limit, …) is reported in the log and skipped. The other devices keep working.

## Inputs

**You usually don't have to configure inputs.** With HEOS CLI and Hybrid the plugin asks the device for its inputs at startup and shows exactly those in the Home app, with the names set on the device (e.g. *Apple TV* or *Nintendo Switch* on a Marantz receiver):

| Device (examples) | Inputs reported by the device |
| --- | --- |
| Denon Home 150 / 250 | AUX In |
| Denon Home Amp | TV, Optical In, Line In |
| Marantz Cinema 60 | the sources enabled on the receiver |

The log shows what was found: `Inputs reported by the device: TV (tv), Optical In (optical_in_1), Line In (line_in_1)`.

Configure `inputs` only if you want to choose the inputs, their names or their order yourself. As soon as you configure inputs, only those are shown in the input list.
If the device can't be reached at startup, the plugin falls back to a list of all known inputs (hidden). Pure AVR Control can't list inputs and always uses that list.

The input IDs depend on the protocol:

| Protocol | Example input IDs |
| --- | --- |
| HEOS CLI and Hybrid | `tv`, `hdmi_arc_1`, `optical_in_1`, `aux_in_1`, `line_in_1`, `bluray`, `game`, `aux1`, `cable_sat` |
| AVR Control | `TV`, `BD`, `GAME`, `MPLAY`, `SAT/CBL`, `DVD`, `CD`, `TUNER`, `AUX1`, `NET` |

IDs of *AVR Control* are written in capital letters, those of *HEOS CLI* and *Hybrid* in small letters; they can't be mixed. On many receivers the input `SAT/CBL` is called *CBL/SAT*.

The plugin settings suggest the known IDs of the protocol as you type (*Inputs* → *Own list*).

Streaming sources (Spotify, TuneIn, AirPlay, stations with their own stream address as *Internet Radio*, …) are recognised and shown as the *current* input, but they can't be selected from the Home app. Start them from the HEOS app, AirPlay or Spotify Connect.

**Finding an ID manually:** select the input once with the HEOS app or the remote, then look at the Homebridge debug log. With HEOS CLI and Hybrid the ID appears as `"mid":"inputs/<id>"`, with AVR Control as `SI<ID>`.

## Languages

The plugin settings in the Homebridge UI are available in these languages:

- English (default)
- German (Deutsch)

The German texts are shown when the Homebridge UI is in German (*Settings* → UI language); all other languages show the English ones. Log messages and the documentation are in English.

## Beta versions

New features and fixes are published as a **beta** first (e.g. `1.5.0-beta.1`) and become a regular version after they have been tested. Betas are not offered to users of the regular version. To try one: Homebridge UI → *Plugins* → ⋮ on this plugin → *Manage Version* → choose the beta, or run `npm install @tplnet/homebridge-heos-multiroom-audio@beta` in the Homebridge storage directory. While you run a beta, the Homebridge UI offers newer betas and later the regular version as updates. Betas can contain errors – please report them as an [issue](https://github.com/tplnet/homebridge-heos-multiroom-audio/issues).

## Platform name

The platform name in `config.json` is **`HeosMultiroomAudio`** (since version 2.0.0). Up to version 1.x it was `DenonHeosAudio` (the name of the original plugin); versions 2.x still accepted it with a warning. **Since version 3.0.0 the old name no longer works:** Homebridge logs `No plugin was found for the platform "DenonHeosAudio" in your config.json`, doesn't start this configuration, and the devices show *No Response* in Apple Home.

To fix it, change the name once – in the editor for the **whole** `config.json`:

> **Don't use the plugin's own settings or its *JSON Config* (⋮ on the plugin) for this.** They only look for the new name, don't show your existing configuration and offer an empty new one instead.

1. Homebridge UI → **JSON Config** in the main menu (the editor for the whole `config.json`).
2. Find the block with `"platform": "DenonHeosAudio"` and change only this line to `"platform": "HeosMultiroomAudio"`. Leave everything else as it is, in particular `_bridge` (child bridge).
3. Save and restart with **Restart HB Service & UI** (Homebridge UI → power icon). The Homebridge UI caches the platform name of a plugin for up to 24 hours – after this restart the plugin settings show your configuration again.

All other settings, the child bridge, the ports and the pairing in Apple Home stay the same. You can change the name before or after updating to 3.0.0.

## Switching from another package

### Switching from @tplnet/homebridge-denon-heos-audio

This plugin was renamed from `@tplnet/homebridge-denon-heos-audio` to `@tplnet/homebridge-heos-multiroom-audio` (version 1.5.0). Your configuration stays the same except for the platform name, which you have to change once (see [Platform name](#platform-name)); the devices keep their pairing in Apple Home. The two packages must not be installed at the same time:

1. Remove the old package **in the terminal**, in the Homebridge storage directory (removing it in the UI may also delete its configuration):

   ```bash
   npm uninstall @tplnet/homebridge-denon-heos-audio
   ```

2. Install `@tplnet/homebridge-heos-multiroom-audio` as described in the [README](../README.md#installation) and restart Homebridge.

### Switching from the original plugin

The original plugin is called `homebridge-denon-heos-audio` (without `@tplnet/`). Your existing configuration can be used, but its platform name `DenonHeosAudio` has to be changed to `HeosMultiroomAudio` (see [Platform name](#platform-name)). Don't run both plugins for the same devices:

1. Remove the original **in the terminal** (removing it in the UI may also delete its configuration):

   ```bash
   npm uninstall homebridge-denon-heos-audio
   ```

2. Install this plugin as described in the [README](../README.md#installation) and restart Homebridge.

# Configuration

[← Back to the README](../README.md)

Everything can be set in the plugin settings of the Homebridge UI, in English and German.

**Getting started**

- [Setup](#setup) – step by step
- [The plugin settings](#the-plugin-settings) – the tabs [Settings](#settings-tab), [Devices in the network](#devices-in-the-network-tab) and [Switches](#switches-tab)

**Good to know**

- [Choosing a control protocol](#choosing-a-control-protocol) – HEOS CLI, AVR Control or Hybrid
- [Inputs](#inputs)
- [How the discovery works](#how-the-discovery-works) – with the device overview in the log

**Reference**

- [Configuration reference](#configuration-reference) – all options for `config.json`
- [Languages](#languages)
- [Beta versions](#beta-versions)
- [Platform name](#platform-name) – updating from 1.x or 2.x
- [Switching from another package](#switching-from-another-package)

## Setup

The plugin is [installed](../README.md#installation) and Homebridge has been restarted. Now open the plugin settings: *Plugins* → ⋮ on this plugin → *Plugin Config*.

### Step 1: Add your devices

On the tab **Settings**:

1. Turn on **Device discovery**.
2. Turn on **Add discovered devices automatically**.
3. Click **Save** and restart Homebridge.

The plugin finds your HEOS devices and adds them with the name from the HEOS app and the matching control protocol.

> Homebridge and the devices must be in the same network (no VLAN or guest network separation).

### Step 2: Check the devices

Open the tab [**Devices in the network**](#devices-in-the-network-tab). It shows every device that was found.

- **Edit** changes a device: name, control protocol, volume limit, inputs, …
- **Exclude** leaves a device out.

Then click **Save** and restart Homebridge.

### Step 3: Add the devices to the Home app

Every device is added to the Home app once, by scanning its QR code – see [Apple Home](apple-home.md#adding-a-device-step-by-step).

### Optional: fixed IP address

With the device discovery on, this isn't necessary: the plugin [follows a changed address](#when-an-ip-address-changes). A fixed address avoids the short time in which the device shows *No Response* until it is found again. If you use the plugin **without** the discovery, it is recommended.

1. Open the web interface of your router.
2. Find the speaker in the list of connected devices.
3. Choose the option to always assign the same address. It is often called *DHCP reservation*, *static lease* or *fixed IP address*.

### Automatic or manual?

A device is either added automatically (steps above) or set up manually. You can combine both: devices that are set up manually are never touched by the automatic setup.

| | Automatic | Manual |
| --- | --- | --- |
| Best for | Simple speakers | AV receivers and amplifiers, own names or a volume limit |
| Name in the Home app | From the HEOS app | Your choice |
| Control protocol | Chosen automatically (Hybrid if supported) | Your choice |
| Inputs | Read from the device | Read from the device, or your own list |
| Volume limit, step size | Defaults (no limit, step 2) | Your choice |
| Device is off when Homebridge starts | Added once it is found (search every 2 minutes) | Always present, shows *No Response* while off |

**Setting up a device manually:** click **Edit** or **Set up** on the tab [Devices in the network](#devices-in-the-network-tab), which fills in everything. This also works with the discovery off. A device that is already in the Home app stays there, because it is recognised by its serial number.

## The plugin settings

*Plugins* → ⋮ on this plugin → *Plugin Config* has three tabs. Nothing is changed before you click **Save**; restart Homebridge afterwards.

### Settings tab

<p><img src="images/settings-form.png" width="600" alt="Plugin settings, tab Settings: name, Device discovery, Add discovered devices automatically, cards of the devices set up manually, excluded devices"></p>

| Part | What you can set |
| --- | --- |
| **General** | Name of the plugin in the log and the two switches for finding devices, see below |
| **Devices set up manually** | One card per device, **Edit** opens it. **Add device** adds an empty entry |
| **Excluded devices** | Devices that are not added automatically (only shown while adding automatically is on). **Exclude device** adds one by its serial number, e.g. a device that is off right now |
| **Troubleshooting** | Console log and its level |

**The two switches under *General*:**

- **Device discovery** searches your network for Denon and Marantz devices with HEOS, at the start and then every 2 minutes. The devices found are listed in the log, and the plugin notices when the IP address of a device changes. On its own it doesn't add any device. Off by default.
- **Add discovered devices automatically** also adds every device found to the plugin, without an entry of its own – except the excluded ones and those set up manually. Each device still has to be [added to the Home app](apple-home.md#adding-a-device-step-by-step) once. Only shown while *Device discovery* is on; off by default.

If you set up all devices manually, you don't need either of them. More: [How the discovery works](#how-the-discovery-works).

An opened device:

<p><img src="images/settings-device.png" width="600" alt="Plugin settings, a device being edited: name, IP address, serial number, control protocol, volume limit and the folded parts When switching on, Inputs and Troubleshooting"></p>

- *Volume*, *When switching on*, *Inputs* and *Troubleshooting* can be folded and show their current value.
- Missing or wrong entries are marked at the field. **Save** is only possible when every device is complete.
- A red note *Debug log on* on the card reminds you to switch the debug log of the device off again.

<a id="device-overview-in-the-plugin-settings"></a>

### Devices in the network tab

Opening the tab searches the network for about 10 seconds, also with *Device discovery* off. **Search again** repeats the search.

<p><img src="images/settings-devices.png" width="600" alt="Plugin settings, tab Devices in the network: a card per example device with model, protocol, IP address, serial number, coloured status and the buttons Edit, Exclude and Include again"></p>

| Status | Meaning | Buttons |
| --- | --- | --- |
| 🟢 *Added automatically* | Found and added by the plugin | **Exclude**, **Edit** |
| 🟣 *Set up manually* | Has its own entry on the settings tab | **Edit**; **Use address** if it was found at another IP address |
| 🟠 *Set up manually, not found* | Has its own entry, but the search didn't find it | **Edit** |
| ⚪ *Excluded* | Is not added automatically | **Include again**, **Edit** |
| ⚪ *Not added* | Found, but adding automatically is off | **Set up** |
| 🟠 *Not reachable* | Found, but neither HEOS CLI nor AVR Control answers | – |

- **Edit** / **Set up** takes the device into *Devices set up manually* and opens it on the settings tab. It stays paired in the Home app.
- **Exclude** / **Include again** changes the list *Excluded devices*.
- **Use address** takes the new IP address of a device into its entry.

### Switches tab

Here the Quick Selects of a device and your HEOS favorites become switches in Apple Home, for the Home app, Siri, scenes and automations. How they work: [Quick Select switches](apple-home.md#quick-select-switches) and [Favorite switches](apple-home.md#favorite-switches).

<p><img src="images/settings-switches.png" width="600" alt="Plugin settings, tab Switches: the opened example device Office with its Quick Selects, a HEOS favorite with its name in Apple Home and the list to add further favorites"></p>

- The tab shows every device that is set up, manually or automatically, with *HEOS CLI* or *Hybrid*. Opening it searches the network.
- **Quick Selects:** turn on the switch next to the button you want.
- **HEOS favorites:** choose a station with **Add favorite**.
- The Quick Selects and favorites themselves are managed in the HEOS app.

## Choosing a control protocol

| Protocol | Best for | Power button in Home | Play / pause / skip | Volume, mute, inputs |
| --- | --- | --- | --- | --- |
| **HEOS CLI** | Smart speakers (Denon Home 150 / 250 / 350, …) | Starts / stops **playback** | ✅ | ✅ |
| **AVR Control** | Older AV receivers without HEOS | Real power on / standby | ❌ | ✅ |
| **Hybrid** | AV receivers and amplifiers with HEOS (e.g. Marantz Cinema series, Denon AVR-X, Denon Home Amp) | Real power on / standby | ✅ | ✅ |

### What the tile in the Home app means

Important for scenes and automations that follow the device, e.g. switching a subwoofer or a fan with it:

| | HEOS CLI | Hybrid / AVR Control |
| --- | --- | --- |
| Tile *On* | the device is **playing** | the device is **switched on** (also while paused) |
| Pause / stop in the HEOS app | tile goes *Off* | tile stays *On* |
| Device goes to standby by itself (automatic standby) | – | tile goes *Off* |
| Music started in the HEOS / Spotify app wakes the device | tile goes *On* | tile goes *On* |

So with *HEOS CLI* an automation bound to the tile switches off at every pause; with *Hybrid* only when the device really goes to standby.

### Switching on and off

**HEOS CLI:** HEOS speakers have no real standby command. The plugin therefore treats "playing" as on and "stopped/paused" as off.

Switching on resumes the last source. If there is nothing to resume (e.g. after the speaker was restarted or a streaming session ended), or playback doesn't start within 8 seconds (25 seconds for a radio station the device is loading), the first HEOS favorite is started, so switching on also works in scenes and automations. You can choose another favorite or turn this off with `powerOnFavorite`.

If a device confirms the start but doesn't react at all within about 3 seconds (seen on a Denon Home Amp right after standby), the plugin first starts the last radio station again itself.

**Hybrid** uses AVR Control for power and HEOS CLI for everything else. Pick it whenever discovery reports both protocols and you want real standby.

Switching on wakes the device and then, like HEOS CLI, continues the last music source – or starts the favorite / Quick Select slot if there is nothing to resume (since 2.1.0). If an **input** was the last source (TV, HDMI, optical, line in …), the device is only switched on: a receiver that was last used for TV doesn't start music.

**What is started when there is nothing to resume**, in this order:

1. the **Quick Select** slot of the device, if `powerOnQuickSelect` is set (1–6) – the favorite is then not used,
2. otherwise the **HEOS favorite** `powerOnFavorite` (default: the first favorite),
3. nothing, if both are `0` – a speaker without anything to resume then can't be switched on from Apple Home.

> **Requirement:** at least one favorite in the HEOS app (*Music → Favorites*, e.g. a radio station), or a Quick Select slot stored on the device and set in `powerOnQuickSelect`. Without either, a speaker that has nothing to resume can't be switched on from Apple Home.

### Wrong protocol

At startup the plugin checks which protocols the device supports. If the configured one isn't supported (e.g. *Hybrid* on a Denon Home 150), it uses a supported one instead and logs a warning:

> `"Office Speaker" doesn't support AVR Control (port 23 closed), so "Hybrid" can't be used. Using "HEOS CLI" instead – please change "Control Protocol" in the plugin settings.`

If a device configured with *HEOS CLI* also supports AVR Control, the log mentions that *Hybrid* is possible. If the device is switched off at startup, the configuration is used unchanged.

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

### Input IDs

The input IDs depend on the protocol:

| Protocol | Example input IDs |
| --- | --- |
| HEOS CLI and Hybrid | `tv`, `hdmi_arc_1`, `optical_in_1`, `aux_in_1`, `line_in_1`, `bluray`, `game`, `aux1`, `cable_sat` |
| AVR Control | `TV`, `BD`, `GAME`, `MPLAY`, `SAT/CBL`, `DVD`, `CD`, `TUNER`, `AUX1`, `NET` |

IDs of *AVR Control* are written in capital letters, those of *HEOS CLI* and *Hybrid* in small letters; they can't be mixed. On many receivers the input `SAT/CBL` is called *CBL/SAT*.

The plugin settings suggest the known IDs of the protocol as you type (*Inputs* → *Own list*).

Streaming sources (Spotify, TuneIn, AirPlay, stations with their own stream address as *Internet Radio*, …) are recognised and shown as the *current* input, but they can't be selected from the Home app. Start them from the HEOS app, AirPlay or Spotify Connect.

### Finding an input ID

Select the input once with the HEOS app or the remote, then look at the Homebridge debug log. With HEOS CLI and Hybrid the ID appears as `"mid":"inputs/<id>"`, with AVR Control as `SI<ID>`.

## How the discovery works

With **Device discovery** on, the plugin searches for HEOS devices at the start and then every 2 minutes. It only asks for HEOS devices (SSDP/UPnP, search target `urn:schemas-denon-com:device:ACT-Denon:1`); other devices in your network are not contacted. If the discovery fails, for example after a network change, it restarts automatically after 1 to 30 minutes.

Adding devices automatically needs the discovery: if you switch it off, adding automatically is switched off as well. The list of excluded devices is kept.

### Device overview in the log

About 30 seconds after the start, the log lists all devices (log level *info* or higher):

```
[Platform] Device overview: 4 found in the network, 2 added automatically, 1 added manually, 1 not added.
[Platform] Name          Model              IP address     Serial number  Protocol  Status
[Platform] Dining Room   Denon Home 250     192.168.1.120  BMC012345678   HEOSCLI   added manually
[Platform] Office        Denon Home 150     192.168.1.112  BLT012345678   HEOSCLI   added automatically
[Platform] Patio Music   Denon Home Amp     192.168.1.149  DCPZ012345678  HYBRID    added automatically
[Platform] Receiver      Marantz CINEMA 60  192.168.1.146  MBZM012345678  HYBRID    not added (excluded)
```

| Status in the log | Meaning |
| --- | --- |
| *added automatically* | Found and added by the plugin |
| *added manually* | Set up manually, with *not found in the network* if the discovery didn't find it |
| *not added* | With the reason: *automatic adding disabled*, *excluded*, *not reachable* or *no supported protocol* |

If a device is found later, an updated overview follows. The supported control protocols of each device (e.g. `AVRCONTROL, HEOSCLI`) are listed in the debug log.

### When an IP address changes

If a device no longer answers at its address and the search finds its serial number at another one, the plugin uses the new address and notes it in the log. This also applies to devices set up manually.

- Until the search has found the device, it shows *No Response*. A [fixed IP address](#optional-fixed-ip-address) avoids this.
- The configuration isn't changed. To save the new address, click **Use address** on the tab [Devices in the network](#devices-in-the-network-tab), then **Save**.

## Configuration reference

All options for editing `config.json` directly. In the plugin settings you don't need these names.

### Example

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

*Cinema* uses the manual configuration, all other discovered devices are added automatically, and the device with the serial number `BLT01234567890` is skipped. Restart Homebridge after changing `config.json`.

### General

| Option | Required | Default | Description |
| --- | --- | --- | --- |
| `name` | no | `HEOS Multiroom-Audio` | Name of the plugin in the Homebridge log. The Homebridge UI shows the log of this plugin (*Plugins* → ⋮ → *Plugin Logs*) only with a name set. |
| `deviceDiscovery` | no | `false` | Searches the network for Denon / Marantz devices and logs the device overview. Needed for `autoAddDiscoveredDevices`; manually configured devices work without it. |
| `autoAddDiscoveredDevices` | no | `false` | Adds every discovered device automatically (see [Automatic or manual?](#automatic-or-manual)). Manually configured devices are not affected. Only works with device discovery: with `"deviceDiscovery": false` it is ignored (warning in the log); without a `deviceDiscovery` entry the discovery runs. |
| `excludedSerialNumbers` | no | `[]` | Serial numbers of discovered devices that should not be added automatically. |

### Devices

`devices` lists the devices set up manually. Each serial number may only appear once. A misconfigured device (unknown protocol, invalid volume limit, …) is reported in the log and skipped; the other devices keep working.

| Option | Required | Default | Description |
| --- | --- | --- | --- |
| `devices[].name` | yes | | Name shown in the Home app. |
| `devices[].serialNumber` | yes | | Serial number of the device (type label of the device, or the device overview of the discovery). |
| `devices[].ip` | yes | | IPv4 address of the device, ideally reserved in the router (see [Fixed IP address](#optional-fixed-ip-address)). |
| `devices[].controlProtocol` | yes | | `HEOSCLI`, `AVRCONTROL` or `HYBRID` (see [above](#choosing-a-control-protocol)). |
| `devices[].volumeLimitEnabled` | no | `false` | Enables the volume limit. |
| `devices[].volumeLimit` | no | `99` | 0–99. With a limit, 100 % in the Home app equals this value on the device. |
| `devices[].volumeStepSize` | no | `2` | 1–10. Volume change per press of the volume buttons in the Remote. |
| `devices[].powerOnFavorite` | no | `1` | HEOS CLI and Hybrid: HEOS favorite that is started when the device is switched on but has nothing to resume (position in the favorite list of the HEOS app, *Music → Favorites*: 1 = first, up to 200; 0 = disabled). The favorite must exist in the HEOS app. Also used for automatically added devices. Not used while `powerOnQuickSelect` is set. |
| `devices[].powerOnQuickSelect` | no | `0` | HEOS CLI and Hybrid: Quick Select slot of the device (the numbered buttons, e.g. 1–3 on a Denon Home 150, 1–6 on a Denon Home 300) that is started instead of the HEOS favorite when the device has nothing to resume. 0 = use the HEOS favorite. Takes precedence over `powerOnFavorite`. |
| `devices[].debug` | no | `false` | Debug log of this device: writes all commands and answers (HEOS and AVR Control) and what the device reports at startup (protocols, inputs, favorites, Quick Select slots) to the normal log, marked with `[debug]`. The Debug Mode of Homebridge or the child bridge isn't needed. In the plugin settings under *Troubleshooting* of the device. Switch it off when you are done. See [Debug log](troubleshooting.md#debug-log). |

### Inputs of a device

| Option | Required | Default | Description |
| --- | --- | --- | --- |
| `devices[].inputs` | no | `[]` | Inputs to show in the Home app, see [Inputs](#inputs). |
| `devices[].inputs[].inputID` | yes | | Input ID, depends on the protocol (see [Input IDs](#input-ids)). Entries without input ID or name are ignored. |
| `devices[].inputs[].name` | yes | | Name shown in the Home app. |
| `devices[].inputs[].showInList` | no | `true` | Hide the input from the input list without removing it. |

### Switches

| Option | Required | Default | Description |
| --- | --- | --- | --- |
| `quickSelectSwitches` | no | `[]` | [Switches in Apple Home](apple-home.md#quick-select-switches) that play one Quick Select of a device (HEOS CLI and Hybrid). Set up on the tab *Switches* of the plugin settings. |
| `quickSelectSwitches[].serialNumber` | yes | | Serial number of the device, also of an automatically added one. |
| `quickSelectSwitches[].slot` | yes | | Number of the Quick Select, 1–6 (depends on the model, e.g. 1–3 on a Denon Home 150). |
| `quickSelectSwitches[].name` | no | device name and number | Name of the switch in Apple Home. |
| `favoriteSwitches` | no | `[]` | [Switches in Apple Home](apple-home.md#favorite-switches) that play a HEOS favorite on a device (HEOS CLI and Hybrid). Set up on the tab *Switches* of the plugin settings. |
| `favoriteSwitches[].serialNumber` | yes | | Serial number of the device, also of an automatically added one. |
| `favoriteSwitches[].station` | yes | | Station id or address of the favorite, as reported by the device. |
| `favoriteSwitches[].stationName` | no | | Name of the station, for the log and if its address changes. |
| `favoriteSwitches[].name` | no | station and device name | Name of the switch in Apple Home. |

### Console log

| Option | Required | Default | Description |
| --- | --- | --- | --- |
| `consoleLogEnabled` | no | `false` | Writes the plugin log directly to the console (debugging only). |
| `consoleLogLevel` | no | `debug` | Log level for the console log. |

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

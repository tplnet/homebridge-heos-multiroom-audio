# Changelog

All notable changes of this project.

## 3.2.0 (2026-12-30)

Combines 3.1.1-beta.1 to beta.6 and 3.2.0-beta.1 to beta.10. No changes to the configuration are needed.

### Added

- **Start your music with a switch in Apple Home: Quick Selects and HEOS favorites.** On the new tab *Switches* of the plugin settings, the Quick Selects of a device (the numbered buttons) and the radio stations in your HEOS favorites can become switches with a name of their own, for the Home app, Siri, scenes and automations. For the protocols HEOS CLI and Hybrid, also for devices that were added automatically. The switches belong to the device, so nothing has to be added to Apple Home again. See [Quick Select switches](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/apple-home.md#quick-select-switches) and [Favorite switches](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/apple-home.md#favorite-switches).
  - *On* plays the station or Quick Select; a device in standby is switched on for it. *Off* switches the device off.
  - A Quick Select switch is on while the Quick Select it started is playing. For music services such as Spotify the plugin only sees the service, not the playlist.
  - A favorite switch is on whenever its station is playing, also if it was started in the HEOS app or with a button on the device. It remembers the station, so the favorites can be sorted differently at any time.
  - The device loads the favorites from the HEOS account over the internet. If the list doesn't load, the plugin uses the one it read before; if the device isn't signed in to the account for a moment, it waits up to 20 seconds. The log tells why a station can't be started.
- Settings page: all tabs start with the same heading, and a red note *Debug log on* on the card of a device set up manually helps not to forget the debug log.
- **Signed releases:** the package and its signed build provenance are attached to the GitHub release, so that everyone can check that it was built from this repository.

### Changed

- AVR Control: the list of known inputs was checked against Denon's protocol documents. New: *Game 1*, *8K*, *Phono*, *Bluetooth*, *HD Radio*, *USB/iPod* and *V.AUX*; `MPLAY` is now called *Media Player*.

### Fixed

- **HEOS CLI / Hybrid: switching on continues the last radio station instead of jumping to the HEOS favorite.** This happened when a device ignored the first "play" or needed long to load the station (a Denon Home Amp needs about 15 seconds after standby). The plugin now starts the station again itself if the device doesn't react, and waits up to 25 seconds while it is loading.
- **Switching off or choosing another input while the device is still starting the music now really stops it.** Before, the music could start afterwards anyway, and a Denon Home Amp on Hybrid was woken up again from standby. Switching on twice in a row (e.g. by a scene and an automation) no longer starts the music twice.
- **AVR Control / Hybrid: inputs with a slash, dot, hyphen or space in their code are recognised**, such as *SAT/CBL* (called *CBL/SAT* on many receivers) or *V.AUX*. With AVR Control, choosing such an input showed an error in the Home app. With Hybrid, the Home app could show another input than the receiver, and switching on could start music although the receiver was set to such an input. Inputs configured as `CBL/SAT`, the ID the plugin suggested before, now work, too.
- **Devices are found more reliably at the start.** If the first search message got lost, a device showed *No Response* for up to 2 minutes. The search is now repeated after 2, 4 and 6 seconds.
- **Homebridge UI 5.31: the window *Plugin Logs* is no longer empty while the *Console Log* of the plugin is switched on.**
- **Names with umlauts and other special characters are always read correctly.** Now and then "Küche" could become "K��che".
- A discovered device that reports neither a name nor a model gets a name that Apple Home accepts, and an unreadable device description no longer writes messages past the plugin log.

## 3.2.0-beta.10 (2026-12-30)

### Changed

- AVR Control: the list of known inputs was checked against Denon's protocol documents. New: *Game 1*, *8K*, *Phono*, *Bluetooth*, *HD Radio*, *USB/iPod* and *V.AUX*; `MPLAY` is now called *Media Player*.

### Fixed

- AVR Control: the plugin suggested the input ID `CBL/SAT`, but receivers use `SAT/CBL` (*CBL/SAT* is only the name). Inputs that are configured as `CBL/SAT` now work, too; nothing has to be changed.
- Documentation: the example configuration used input IDs of AVR Control for a device on *Hybrid*, where they don't work.

## 3.2.0-beta.9 (2026-12-30)

### Fixed

- **AVR Control / Hybrid: inputs with a slash in their code, such as *SAT/CBL*, are recognised.** The same applies to codes of older receivers with a dot, hyphen or space (*V.AUX*, *DVR-1*).
  - AVR Control: choosing such an input showed an error in the Home app, and the current input was not shown.
  - Hybrid: the Home app could show another input than the receiver, and switching the receiver on could start music although it was set to such an input.

## 3.2.0-beta.8 (2026-12-29)

### Fixed

- **Favorite switches: a device that loses its sign-in to the HEOS account for a moment no longer makes the start fail right away** (seen on a Denon Home 150; favorites are missing in the HEOS app then, too). The plugin waits up to 20 seconds until the device is signed in again and then starts the station. If that doesn't happen, the log names the reason.
- At the start, the HEOS favorites are only read once per device instead of twice.

## 3.2.0-beta.7 (2026-12-29)

### Fixed

- Quick Select switches: a TuneIn station is now recognised by its id instead of its name. A speaker can report an empty name for a moment, which could have switched the switch off and on again.

## 3.2.0-beta.6 (2026-12-29)

### Added

- Settings page: a red note *Debug log on* on the card of a device that was set up manually, so that the debug log isn't forgotten after looking for an error.

## 3.2.0-beta.5 (2026-12-29)

### Fixed

- **A favorite switch no longer goes off again if the list of HEOS favorites doesn't load** (seen once on a Denon Home 150). The plugin then uses the list it read before and checks afterwards that the right station is playing. If the favorites were sorted differently in the meantime, it stops the wrong station and says so in the log.
- The device loads the HEOS favorites from the HEOS account over the internet, and sometimes that fails. If that happens at the start, the plugin now tries again every minute for a while.

## 3.2.0-beta.4 (2026-12-29)

### Added

- **HEOS favorites as switches in Apple Home**, next to the Quick Selects: click *Add favorite* at a device on the tab *Switches* and choose the radio stations. The favorites belong to the HEOS account, so every device that is signed in to it has the same list, and there can be more of them than Quick Selects. For the protocols HEOS CLI and Hybrid. See [Favorite switches](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/apple-home.md#favorite-switches).
  - The switch is on whenever its station is playing, also if it was started in the HEOS app or with a button on the device. *Off* switches the device off.
  - The switch remembers the station, not its position: the favorites can be sorted differently in the HEOS app. If the station is no longer a favorite, the switch starts nothing, Apple Home shows an error and the log tells why.

### Changed

- Settings page: the tab *Quick Selects* is now called *Switches* and shows the Quick Selects and the HEOS favorites of each device. Switches that are already set up stay as they are.

### Fixed

- Hybrid: an AV receiver that reports its old input while waking up no longer cancels the start of a Quick Select switch.
- Hybrid: choosing an input in the Home app while the device is still starting the music no longer switches back to the music.

## 3.2.0-beta.3 (2026-12-28)

### Changed

- Settings page: the tab *Settings* starts with the icon and the name of the plugin, so all tabs have the same heading.

## 3.2.0-beta.2 (2026-12-28)

### Changed

- **Quick Select switches: shorter suggested names that can still be told apart when the Home app cuts them off.** The name of the Quick Select comes first, then the device without words like *Speaker* or *Music*: *Radio One Kitchen* instead of *HEOS Kitchen Speaker Radio One*. Quick Selects with the same name (e.g. *Spotify*) get their number. Names that are already saved stay as they are: change them on the tab *Quick Selects*, or switch the switch off and on again there for a new suggestion.
- Settings page: the tab *Quick Selects* shows the search like *Devices in the network*, with a progress line and the button *Search again*, which also reads the Quick Selects of the devices again.

## 3.2.0-beta.1 (2026-12-28)

### Added

- **Quick Selects as switches in Apple Home.** On the new tab *Quick Selects* of the plugin settings, every Quick Select of a device can get a switch with a name of its own. It plays exactly this Quick Select (a radio station, a Spotify playlist, …): in the Home app, with Siri, in scenes and automations. The switches belong to the device, so nothing has to be added to Apple Home again. For the protocols HEOS CLI and Hybrid, also for devices that were added automatically. See [Quick Select switches](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/apple-home.md#quick-select-switches).
  - A device in standby is switched on for it. *Off* switches the device off.
  - The switch is on while its Quick Select is playing, and goes off when something else is played. For music services such as Spotify the plugin only sees the service, not the playlist.
  - A Quick Select started with the button on the device doesn't switch the switch on.

## 3.1.1-beta.6 (2026-12-28)

### Fixed

- **Homebridge UI 5.31: the window *Plugin Logs* is no longer empty while the *Console Log* of the plugin is switched on.** Since this version the Homebridge UI also looks at the colour of the timestamp and counted these lines as lines of Homebridge itself, so they could also appear in the window of another plugin. Lines written before the update stay where they are. The normal log was not affected.

## 3.1.1-beta.5 (2026-12-28)

### Added

- **Signed releases:** the package and its signed build provenance are attached to the GitHub release, so that everyone can check that it was built from this repository.

### Fixed

- **Names with umlauts and other special characters are always read correctly.** If the answer of a device arrived in several parts and was split in the middle of such a character, "Küche" could become "K��che", for example in the names of favorites, Quick Selects and inputs.
- An unreadable device description no longer writes messages of the XML parser to the console, past the plugin log.
- A discovered device that reports neither a name nor a model always gets a name that Apple Home accepts.

### Internal

- New unit tests check fixed rules with 1,000 random and deliberately odd values each (fast-check, only used for development), for example that nothing a device sends can crash the plugin.

## 3.1.1-beta.4 (2026-12-26)

### Fixed

- **Hybrid: a device that is switched off while it is still starting the music really goes to standby.** With beta.3 the music no longer started, but a Denon Home Amp stayed on: it ignores a standby command right after waking up. The plugin now waits a few seconds before switching it off again, and repeats that if the device doesn't answer.

## 3.1.1-beta.3 (2026-12-26)

### Fixed

- **Hybrid: a device that is switched off while it is still starting the music stays off.** A Denon Home Amp went to standby, but was woken up again by the start of the radio station it had already accepted, and played about 20 seconds later. If the device wakes up like this right after switching off, the plugin now stops the playback and switches it off again. A device that is switched on in the HEOS app or with its remote is not affected.

## 3.1.1-beta.2 (2026-12-26)

### Fixed

- **HEOS CLI / Hybrid: a radio station that takes long to start is no longer replaced by the HEOS favorite when switching on.** After standby, a Denon Home Amp needs about 15 seconds until it plays anything (also when started in the HEOS app); the plugin gave up after 8 seconds. If the device reacts and is loading a station, the plugin now waits up to 25 seconds. The same applies to the *Power On Favorite* itself.
- **Switching off or choosing another input while the device is still starting the music now really stops it.** Before, the plugin could start the HEOS favorite afterwards. Switching on twice in a row (e.g. by a scene and an automation) no longer starts the music twice.

## 3.1.1-beta.1 (2026-12-26)

### Fixed

- **HEOS CLI / Hybrid: switching on continues the last radio station even if the device ignores the first "play", and the music starts sooner.** A Denon Home Amp confirmed "play" right after standby, but did nothing; after 8 seconds the HEOS favorite started instead of the last station (about 15 seconds until there was music). Now the plugin notices after about 3 seconds that the device doesn't react and starts the last station again itself: as HEOS favorite if it is one, otherwise by its stream address. Other sources (e.g. Spotify) get a second "play". The *Power On Favorite* / *Power On Quick Select* only starts if that doesn't help either. A device that does react still gets 8 seconds, so slow stations aren't replaced. The log shows `The device did not react to "play", starting the last station again`.
- **Devices are found more reliably at the start.** If the first search message got lost, a device was only added with the next search 2 minutes later and showed *No Response* until then. The search is now repeated after 2, 4 and 6 seconds.

## 3.1.0 (2026-12-26)

Combines 3.1.0-beta.1 and beta.2. No changes to the configuration are needed.

### Added

- **The plugin follows a changed IP address (*Device Discovery* on).** If a device no longer answers at its address and the search finds its serial number at another one, the plugin uses the new address without a restart and notes it in the log. This applies to devices set up manually and to automatically added ones. The configuration isn't changed by this: on the tab *Devices in the network*, a device set up manually shows the new address with the button *Use address*.
- **Settings page: *Edit* also for devices set up manually.** On the tab *Devices in the network* it opens the entry of the device on the *Settings* tab, also when the device wasn't found.

### Changed

- **Devices appear in Apple Home with the icon of a speaker or an audio receiver instead of a TV:** Denon Home speakers and other devices with the protocol *HEOS CLI* as a speaker, the Denon Home Amp and AV receivers (*Hybrid*, *AVR Control*) as an audio receiver. Devices that are already in Apple Home change their icon by themselves after the update and stay paired. Power, inputs and the Remote work as before.

## 3.1.0-beta.2 (2026-12-25)

### Changed

- **Devices appear in Apple Home with the icon of a speaker or an audio receiver instead of a TV:** Denon Home speakers and other devices with the protocol *HEOS CLI* as a speaker, the Denon Home Amp and AV receivers (*Hybrid*, *AVR Control*) as an audio receiver. Power, inputs and the Remote work as before. Devices that are already in Apple Home may keep the TV icon; to get the new one, remove the device from Apple Home and add it again – its room, scenes and automations then have to be set up again.

## 3.1.0-beta.1 (2026-12-25)

### Added

- **Settings page: *Edit* also for devices set up manually.** On the tab *Devices in the network* it opens the entry of the device on the *Settings* tab, also when the device wasn't found.
- **The plugin follows a changed IP address (*Device Discovery* on).** If a device no longer answers at its address and the search finds its serial number at another one, the plugin uses the new address without a restart and notes it in the log. This applies to devices set up manually and to automatically added ones. The configuration isn't changed by this: on the tab *Devices in the network*, a device set up manually shows the new address with the button *Use address*.

## 3.0.1 (2026-12-25)

### Fixed

- **HEOS CLI / Hybrid: a radio station that was added by its stream address no longer causes errors.** While such a station played, every query of the Home app logged `An error occurred while getting current input. InvalidResponseException: Payload does not include sid!` with a stack trace, and the Home app got no answer for the input. The device reports these stations without a HEOS source (`"sid":0`). Now the input is shown as *Internet Radio*; a source the plugin doesn't know is shown as *Unknown Input* instead of an error.

## 3.0.0 (2026-12-25)

New plugin settings in the Homebridge UI, and the old platform name `DenonHeosAudio` is removed. The control of the devices is the same as in 2.2.4.

**Before updating, check the platform name:** in *JSON Config* of the main menu the plugin's block must say `"platform": "HeosMultiroomAudio"`. If you have never changed it since version 1.x, it still says `DenonHeosAudio`.

### Changed

- **Breaking: the old platform name `DenonHeosAudio` no longer works** (announced in 2.2.3). It was the name up to version 1.x and of the original plugin; versions 2.x still accepted it with a warning. A configuration that still uses it is not started anymore: Homebridge logs `No plugin was found for the platform "DenonHeosAudio" in your config.json` and the devices show *No Response*. Change only this name to `HeosMultiroomAudio` – see [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name). All other settings and the pairing in Apple Home stay the same.
- **New plugin settings, tab *Settings*:** switches with short explanations and one card per manually configured device that opens for editing, instead of the generic form of the Homebridge UI.
  - *Volume*, *When switching on*, *Inputs* and *Troubleshooting* fold and show their current value.
  - *When switching on* is a choice between *Favorite*, *Quick Select* and *Nothing* (so far two numbers with 0 = off), *Inputs* between *Read from the device* and *Own list*.
  - Missing or wrong entries are marked at the field, and *Save* is disabled until every device is complete.
  - Excluded devices: *Exclude device* by serial number and *Include again*, with the names of the devices once the devices tab has been opened.
- **New look for the tab *Devices in the network*:** one card per device with an icon and a coloured status, a summary above the list, a progress line while the search is running. *Edit* and *Set up* open the device right away on the settings tab.
- Both tabs follow the theme colour and the dark mode of the Homebridge UI and fit on a phone, in English and German.
- The options in `config.json` are the same. Switching off *Device discovery* keeps the list of excluded devices (it was removed from the configuration so far), and empty device or input entries of the old form are left out with the next change.
- Technical: only `HeosMultiroomAudio` is registered (`LegacyDenonAudioPlatform` and `LEGACY_PLATFORM_NAME` removed); the name no longer clashes with the original plugin `homebridge-denon-heos-audio`. The settings page consists of `page.js`, `settings.js`, `overview.js`, `texts.js` and `page.css` in `homebridge-ui/public`. Tested with Homebridge 2.6.0.

## 3.0.0-rc.2 (2026-12-24)

Release candidate: the same as 3.0.0-rc.1 except for the fix below.

### Fixed

- Plugin settings, tab *Devices in the network*: the progress line of the search no longer stops after switching to the *Settings* tab and back while the search is running (the search itself continued).

## 3.0.0-rc.1 (2026-12-23)

Release candidate: the same as the coming 3.0.0 unless a problem turns up. All changes since 2.2.4 are listed under 3.0.0-beta.1 to beta.3 below. **Before updating from 2.x:** the platform name in `config.json` must be `HeosMultiroomAudio` – see [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name).

### Fixed

- Plugin settings, IP address of a device: the hint no longer reads as if a fixed address were required. The address can come from DHCP, it only should stay the same (e.g. with a DHCP reservation in the router).

## 3.0.0-beta.3 (2026-12-23)

### Changed

- **New *Settings* tab of the plugin settings**, in the same style as the devices tab, instead of the generic form of the Homebridge UI:
  - switches and short explanations; one card per manually configured device that opens for editing; *Volume*, *When switching on*, *Inputs* and *Troubleshooting* fold and show their current value,
  - *When switching on* is a choice between *Favorite*, *Quick Select* and *Nothing* (so far two numbers with 0 = off), *Inputs* between *Read from the device* and *Own list*,
  - missing or wrong entries are marked at the field, and *Save* is disabled until every device is complete,
  - *Exclude device* and *Include again* for the excluded devices, with their names once the devices tab has been opened,
  - no empty device or input entries anymore; existing ones are left out with the next change.
- The options in `config.json` are the same, existing configurations keep working.
- *Edit* / *Set up* on the devices tab opens the device right away on the settings tab.
- Switching off *Device discovery* keeps the list of excluded devices (it was removed from the configuration so far).

## 3.0.0-beta.2 (2026-12-23)

### Fixed

- Plugin settings, tab *Devices in the network*: the plugin icon no longer has a light edge in the dark mode of the Homebridge UI (the icon now has a transparent background).

## 3.0.0-beta.1 (2026-12-23)

### Changed

- **Breaking: the old platform name `DenonHeosAudio` no longer works** (announced in 2.2.3). It was the platform name up to version 1.x and of the original plugin; versions 2.x still accepted it with a warning. A configuration that still uses it is not started anymore: Homebridge logs `No plugin was found for the platform "DenonHeosAudio" in your config.json` and the devices show *No Response*. Change `"platform": "DenonHeosAudio"` to `"platform": "HeosMultiroomAudio"` in *JSON Config* of the main menu – see [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name). All other settings and the pairing in Apple Home stay the same.
- Technical: only `HeosMultiroomAudio` is registered (`LegacyDenonAudioPlatform` and `LEGACY_PLATFORM_NAME` removed); the name no longer clashes with the original plugin `homebridge-denon-heos-audio`.
- **New look for the plugin settings, tab *Devices in the network*:** one card per device instead of the table, with an icon (speaker, amplifier, receiver) and a coloured status; a summary above the list (e.g. *6 devices in the network – 2 automatic · 2 manual · 1 excluded*); a progress line and placeholders while the search is running. It follows the theme colour and the dark mode of the Homebridge UI and fits on a phone without scrolling sideways. The functions (*Edit*, *Set up*, *Exclude*, *Include again*, *Search again*) are the same.

## 2.2.4 (2026-12-22)

Same as 2.2.4-beta.5.

### Fixed

- **A connection that died without being closed is noticed** (e.g. after a power cut, when the device lost its Wi-Fi, or after some router restarts). So far the plugin kept such a connection: commands only timed out, changes made on the device itself no longer reached Apple Home, and a new connection was opened only much later. Now the plugin opens a new connection as soon as a command gets no data back at all, and TCP keepalive notices a dead connection also while nothing is sent.
- **A device that is switched off at the mains: "No Response" instead of errors or a wrong state.** Switching it in the Home app logged an error with stack trace each time, and the tile simply took over the new state (or jumped back to "On"). Now the log shows one warning (*The device is not reachable … the plugin keeps trying*), the tile shows "No Response", and *The device is reachable again* once it is back – no restart needed.
- **Faster "No Response" and fewer connection attempts while a device is unreachable:** every waiting request of the Home app tried to connect on its own, 5 seconds each, one after the other. Now the waiting requests fail at once after a failed attempt; the next attempt follows after 5 seconds. A connection error lets a waiting command fail at once instead of after the timeout.
- **AVR Control / Hybrid: changes made on the receiver while the plugin waited for an answer are no longer lost** (e.g. an input or volume change on the receiver while switching on). Apple Home showed the old input or volume until the next query.

### Changed

- One runtime dependency less: the log timestamp no longer needs `date-fns`.
- More tests (hybrid mode, protocol check, AVR Control commands, the Home app controls, dead connections): line coverage 76 % → 91 %.
- Tested with Homebridge 2.6.0.

## 2.2.4-beta.5 (2026-12-22)

### Fixed

- **A device that was just switched off at the mains is noticed a little earlier**, so the first switch in the Home app already shows "No Response". Queries the Home app had already given up on (it waits only 1.5 seconds) weren't evaluated; when their connection attempt failed a few seconds later, the plugin didn't count that as "not reachable" yet. A late answer likewise marks the device as reachable again.

## 2.2.4-beta.4 (2026-12-22)

### Fixed

- **Switching a device that is switched off at the mains: Apple Home shows "No Response".** So far the tile simply took over the new state (on or off), because switching continues in the background and HomeKit got its answer right away. Once the plugin knows the device is unreachable, it now answers HomeKit with the result of the attempt; when the device is back, switching works and the log shows *The device is reachable again*.
- **AVR Control / Hybrid: changes made on the receiver while the plugin waited for an answer are no longer lost.** A line from the receiver that wasn't the answer to the waiting command was dropped, e.g. an input or volume change on the receiver while switching on (which waits up to 5 seconds). Apple Home then showed the old input or volume until the next query. Now such lines are handled like any other change event.

### Changed

- More tests (hybrid mode, protocol check, AVR Control commands, the Home app controls): line coverage 76 % → 91 %.

## 2.2.4-beta.3 (2026-12-22)

### Fixed

- **Switching off a device that is switched off at the mains: the tile no longer jumps back to "On".** When switching failed, the plugin asked the device for its state and, if it didn't answer, showed the previous state again. Now the tile shows "No Response" instead of a guessed state.

## 2.2.4-beta.2 (2026-12-22)

### Fixed

- **A device that is switched off at the mains no longer fills the log with errors.** Switching it in the Home app logged `An error occurred while setting power status. ConnectionTimeoutException …` each time. Now it is the same single warning as for queries (*The device is not reachable … the plugin keeps trying*), and *The device is reachable again* once switching works again.
- **Faster "No Response" and fewer connection attempts while a device is unreachable:** every waiting request of the Home app tried to connect on its own, one after the other, 5 seconds each (several requests took half a minute, and a switch command waited behind them). Now, right after a failed attempt, the waiting requests fail at once; the next attempt follows after 5 seconds.

## 2.2.4-beta.1 (2026-12-22)

### Fixed

- **A connection that died without being closed is noticed** (e.g. after a power cut, when the device lost its Wi-Fi, or after some router restarts). So far the plugin kept such a connection: commands only timed out, changes made on the device itself no longer reached Apple Home, and a new connection was opened only much later. Now the plugin opens a new connection as soon as a command gets no data back at all, and TCP keepalive notices a dead connection also while nothing is sent.
- A connection error lets the command that is waiting for an answer fail at once instead of only after the timeout.

### Changed

- One runtime dependency less: the log timestamp no longer needs `date-fns`.

## 2.2.3 (2026-12-13)

Same as 2.2.3-beta.1.

### Changed

- **Announcement: the old platform name `DenonHeosAudio` no longer works from version 3.0.0.** If the log shows *The platform name "DenonHeosAudio" in config.json is outdated*, change it to `HeosMultiroomAudio` now – see [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name). The warning in the log says so too.

### Fixed

- **AVR Control / Hybrid: switching on or to standby no longer reports an error when the receiver confirms late** (seen on a Marantz Cinema 60: `response for command 'PWSTANDBY' timed out after 1000ms`, although it went to standby). A receiver confirms switching only after it has finished (e.g. stopped HEOS playback), so the plugin now waits up to 5 seconds. Without a confirmation it asks the receiver for its state and only reports a problem if it didn't switch.
- Log: a command the device didn't answer in time is one warning without a stack trace, like a refused command.

## 2.2.3-beta.1 (2026-12-12)

### Changed

- **Announcement: the old platform name `DenonHeosAudio` no longer works from version 3.0.0.** If the log shows *The platform name "DenonHeosAudio" in config.json is outdated*, change it to `HeosMultiroomAudio` now – see [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name). The warning in the log says so too.

### Fixed

- **AVR Control / Hybrid: switching on or to standby no longer reports an error when the receiver confirms late** (seen on a Marantz Cinema 60: `response for command 'PWSTANDBY' timed out after 1000ms`, although it went to standby). A receiver confirms switching only after it has finished (e.g. stopped HEOS playback), so the plugin now waits up to 5 seconds. Without a confirmation it asks the receiver for its state and only reports a problem if it didn't switch.
- Log: a command the device didn't answer in time is one warning without a stack trace, like a refused command.

## 2.2.2 (2026-12-08)

Same as 2.2.2-beta.1.

### Fixed

- **A device switched on while Homebridge is running gets its inputs** (e.g. *AUX In*): a speaker answers the discovery right after switching on, before it can report its inputs, so it was added with all inputs hidden (log: `Could not read the inputs from the device … Using the default input list.`). The inputs were only read at the next query of the Home app. Now the plugin reads them again by itself after 30 seconds, 1, 2 and 5 minutes until the device reports them (log: `Inputs reported by the device: … (read later, they couldn't be read at startup).`).

## 2.2.2-beta.1 (2026-12-07)

### Fixed

- **A device switched on while Homebridge is running gets its inputs** (e.g. *AUX In*): a speaker answers the discovery right after switching on, before it can report its inputs, so it was added with all inputs hidden (log: `Could not read the inputs from the device … Using the default input list.`). The inputs were only read at the next query of the Home app. Now the plugin reads them again by itself after 30 seconds, 1, 2 and 5 minutes until the device reports them (log: `Inputs reported by the device: … (read later, they couldn't be read at startup).`).

## 2.2.1 (2026-11-30)

Same as 2.2.1-beta.1, checked with Homebridge 2.5.1 and Homebridge UI 5.30.2.

### Changed

- **Log: a command the device refuses is one warning with the reason the device gave**, e.g. `The device refused getting volume (eid=13: Processing previous command).`, instead of an error with a stack trace per command. Further refusals in the next 10 seconds are summarized in one line (`The device refused 5 more commands right after that`), the details are in the debug log. Other errors are logged as before. See [Troubleshooting](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/troubleshooting.md).
- Technical: checked with Homebridge 2.5.1 and Homebridge UI 5.30.2 (settings page); `@homebridge/plugin-ui-utils` 2.3.1, development dependency `homebridge` ^2.5.1.

### Fixed

- HEOS CLI: if the device answers *eid=2: ID Not Valid* (its HEOS player id changed, e.g. after a restart or firmware update of the device), the plugin looks up the player id again and repeats the command once, instead of failing until the next Homebridge restart.

## 2.2.1-beta.1 (2026-11-28)

### Changed

- **Log: a command the device refuses is one warning with the reason the device gave**, e.g. `The device refused getting volume (eid=13: Processing previous command).`, instead of an error with a stack trace per command. Further refusals in the next 10 seconds are summarized in one line (`The device refused 5 more commands right after that`), the details are in the debug log. Other errors are logged as before. See [Troubleshooting](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/troubleshooting.md).

### Fixed

- HEOS CLI: if the device answers *eid=2: ID Not Valid* (its HEOS player id changed, e.g. after a restart or firmware update of the device), the plugin looks up the player id again and repeats the command once, instead of failing until the next Homebridge restart.

## 2.2.0 (2026-11-27)

Combines 2.2.0-beta.1 and 2.2.0-beta.2.

### Added

- **Device overview in the plugin settings:** *Plugin Config* has a second tab, *Devices in the network* (the settings form stays on the first tab, *Settings*). Opening the tab searches the network once (about 10 seconds, also with *Device Discovery* off) and lists every device with IP address, serial number, control protocol and status (added automatically, set up manually, excluded, not added, not reachable). **Edit** takes an automatically added device into *Devices (manual setup)* on the *Settings* tab, where its settings – e.g. the control protocol – can be changed; it stays paired in the Home app. **Exclude** / **Include again** maintain *Excluded Devices*, **Set up** adds a found device manually. Nothing is changed before *Save*. English and German. See [Device overview](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#device-overview-in-the-plugin-settings).
- Technical: custom settings page of the Homebridge UI (`customUi`, `homebridge-ui/`, new dependency `@homebridge/plugin-ui-utils`); the search uses the discovery and protocol check of the plugin.

### Changed

- **Settings form: *Device Discovery* is off by default.** Manually configured devices (*Devices*) work without it. Existing configurations keep their setting.
- Settings form: *Add Discovered Devices Automatically* is only shown while *Device Discovery* is on, and *Excluded Devices* only while both are on – adding devices automatically needs the discovery. Note: when you switch off *Device Discovery* and save, the Homebridge UI removes these two settings from the configuration, including the list of excluded devices.
- `"deviceDiscovery": false` now also switches off `autoAddDiscoveredDevices` (before, auto-add started the discovery anyway); the log warns about this combination. A configuration without a `deviceDiscovery` entry and with `autoAddDiscoveredDevices` keeps the discovery, as before.
- The hint for the serial number of a device names the type label of the device and the device overview of the discovery.

## 2.2.0-beta.2 (2026-11-27)

### Added

- **Device overview in the plugin settings:** *Plugin Config* has a second tab, *Devices in the network* (the settings form stays on the first tab, *Settings*). Opening the tab searches the network once (about 10 seconds, also with *Device Discovery* off) and lists every device with IP address, serial number, control protocol and status (added automatically, set up manually, excluded, not added, not reachable). **Edit** takes an automatically added device into *Devices (manual setup)* on the *Settings* tab, where its settings – e.g. the control protocol – can be changed; it stays paired in the Home app. **Exclude** / **Include again** maintain *Excluded Devices*, **Set up** adds a found device manually. Nothing is changed before *Save*. English and German. See [Device overview](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#device-overview-in-the-plugin-settings).
- Technical: custom settings page of the Homebridge UI (`customUi`, `homebridge-ui/`, new dependency `@homebridge/plugin-ui-utils`); the search uses the discovery and protocol check of the plugin.

## 2.2.0-beta.1 (2026-11-26)

### Changed

- **Settings form: *Device Discovery* is off by default.** Manually configured devices (*Devices*) work without it. Existing configurations keep their setting.
- Settings form: *Add Discovered Devices Automatically* is only shown while *Device Discovery* is on, and *Excluded Devices* only while both are on – adding devices automatically needs the discovery. Note: when you switch off *Device Discovery* and save, the Homebridge UI removes these two settings from the configuration, including the list of excluded devices.
- `"deviceDiscovery": false` now also switches off `autoAddDiscoveredDevices` (before, auto-add started the discovery anyway); the log warns about this combination. A configuration without a `deviceDiscovery` entry and with `autoAddDiscoveredDevices` keeps the discovery, as before.
- The hint for the serial number of a device names the type label of the device and the device overview of the discovery.

## 2.1.1 (2026-11-24)

Same as 2.1.1-beta.1.

### Fixed

- **Fresh installation: the settings form showed "Config Validation Failed" and couldn't be saved** (since 1.5.2). The Homebridge UI starts the form with one empty device entry, and the required fields of a device entry made this empty entry invalid. Now name, serial number, IP address and control protocol are only required once one of name, serial number or IP address is filled in; a half-filled entry still can't be saved. Existing configurations were not affected.
- The plugin ignores a device entry without name, serial number and IP address (the empty entry the settings form saves) instead of reporting it as a misconfigured device.

### Changed

- Settings form: the device fields are no longer marked with `*`; the description of *Devices* names the required fields.

## 2.1.1-beta.1 (2026-11-24)

### Fixed

- **Fresh installation: the settings form showed "Config Validation Failed" and couldn't be saved** (since 1.5.2). The Homebridge UI starts the form with one empty device entry, and the required fields of a device entry (declared as a list since 1.5.2 for the Homebridge verification) made this empty entry invalid. Now name, serial number, IP address and control protocol are only required once one of name, serial number or IP address is filled in; a half-filled entry still can't be saved. Existing configurations were not affected.
- The plugin ignores a device entry without name, serial number and IP address (the empty entry the settings form saves) instead of reporting it as a misconfigured device.

### Changed

- Settings form: the device fields are no longer marked with `*`; the description of *Devices* names the required fields.

## 2.1.0 (2026-11-24)

Combines 2.0.1-beta.1 to 2.0.1-beta.6, 2.1.0-beta.1 and 2.1.0-beta.2.

### Added

- **Debug log per device:** new option *Debug log* in the device entry (settings form: section *Troubleshooting*, config: `debug`). All commands and answers of this one device (HEOS and AVR Control) are written to the normal log and the *Plugin Logs* window, marked with `[debug]`, without the Debug Mode of Homebridge or the child bridge. At startup the plugin also logs the protocols the device supports and the inputs, HEOS favorites and Quick Select slots it reports. See [Debug log](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/troubleshooting.md#debug-log).

### Changed

- **Hybrid: switching on continues the music**, like HEOS CLI: the last HEOS music source (Spotify, radio, AirPlay …) continues; if there is nothing to resume, the *Power On Favorite* / *Power On Quick Select* slot is started. If the receiver is on an input (TV, HDMI, optical, Apple TV …), it is only switched on – a receiver last used for TV doesn't start music. The input is read from the receiver itself via AVR Control (`SI?`), because HEOS doesn't notice an input changed with the receiver's remote.
- Settings form and documentation: *Power On Favorite* and *Power On Quick Select* apply to HEOS CLI and Hybrid; [Choosing a control protocol](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#choosing-a-control-protocol) explains what the tile in the Home app means (HEOS CLI: playing; Hybrid: switched on, also while paused) – important for automations that follow the device.
- A device that isn't reachable (e.g. switched off at the mains) no longer floods the log: one warning (`The device is not reachable … Apple Home shows "No Response" until it is back`) and an info when it is back. Details are in the debug log.
- Log lines of a device no longer repeat its name; the playing position HEOS reports every second is not written to the debug log.

### Fixed

- Switching on a HEOS CLI or Hybrid device with nothing to resume: the plugin checks that the favorite / Quick Select slot actually starts playing and tries a second time if not (a Denon Home Amp idle for several days confirmed the first start but stayed silent).
- Hybrid: the Home app showed the last HEOS music source (e.g. *TuneIn*) as current input although the receiver was on another input (e.g. Apple TV). The current input now comes from the receiver; only for HEOS music the exact source comes from HEOS.
- If a device wasn't reachable at startup, its inputs are read as soon as it answers (until now the list stayed empty until the next restart).
- A speaker that was just switched on at the mains reports no source yet; this is no longer logged as an error ("Payload does not include sid").
- Spelling in log messages ("occurred").

## 2.1.0-beta.2 (2026-11-24)

### Changed

- Debug log per device: the HEOS favorites are read only once at startup (the debug output and the check of *Power On Favorite* / *Power On Quick Select* share the answer).
- Log lines of a device no longer repeat its name (e.g. `[Kitchen] getActive.` instead of `[Kitchen] getActive for Kitchen.`).
- The protocol check of a device with *Debug log* is logged with the device name only (without `[Platform]` in front).

## 2.1.0-beta.1 (2026-11-24)

Contains all fixes of 2.0.1-beta.1 to 2.0.1-beta.6 (there is no 2.0.1 release).

### Added

- **Debug log per device:** new option *Debug log* in the device entry (settings form: section *Troubleshooting*, config: `debug`). All commands and answers of this one device (HEOS and AVR Control) are written to the normal log, marked with `[debug]`, without the Debug Mode of Homebridge or the child bridge. At startup the plugin also logs the protocols the device supports and the inputs, HEOS favorites and Quick Select slots it reports. See [Debug log](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/troubleshooting.md#debug-log).

### Changed

- HEOS CLI: the playing position the device reports every second while playing is no longer written to the debug log.

## 2.0.1-beta.6 (2026-11-23)

### Fixed

- Hybrid: the Home app showed the last HEOS music source (e.g. *TuneIn*) as current input although the receiver was on another input (e.g. Apple TV, set with its remote). The current input is now read from the receiver via AVR Control; only for HEOS music (`NET`, Bluetooth …) the exact source comes from HEOS.

## 2.0.1-beta.5 (2026-11-23)

### Fixed

- Hybrid: the receiver still started the HEOS favorite when it was last set to an input with its own remote (e.g. Apple TV on a Marantz Cinema 60). HEOS doesn't notice an input changed on the receiver and keeps reporting the last music source (e.g. TuneIn). Before switching on, the plugin now asks the receiver itself via AVR Control (`SI?`): on a HEOS music source (`NET`, Bluetooth, USB …) the music continues or the favorite starts; on an input (`AUX1`, `BD`, `GAME` …) the receiver is only switched on. If AVR Control doesn't answer, the check via HEOS of 2.0.1-beta.4 is used.

## 2.0.1-beta.4 (2026-11-23)

### Fixed

- Hybrid: a receiver that was last used with an input (e.g. Apple TV on a Marantz Cinema 60) started the HEOS favorite when switched on (2.0.1-beta.2). Right after waking up, the receiver reports no source for a moment, so the input wasn't recognised. The last source is now read before switching on, while the device is still in standby, and checked again afterwards: if either is an input, the device is only switched on.

## 2.0.1-beta.3 (2026-11-23)

### Fixed

- A device that isn't reachable (e.g. switched off at the mains) no longer floods the log: instead of an error with stack trace at every query of the Home app, the plugin logs one warning (`The device is not reachable … Apple Home shows "No Response" until it is back`) and an info when it is back (`The device is reachable again.`). Details are in the debug log.
- If a device wasn't reachable at startup, its inputs are now read as soon as it answers; until now the input list stayed empty until the next restart.
- A speaker that was just switched on at the mains reports no source yet; this is no longer logged as an error ("Payload does not include sid").
- Spelling in log messages ("occurred").

## 2.0.1-beta.2 (2026-11-23)

### Changed

- **Hybrid: switching on continues the music**, like HEOS CLI: after the device has woken up, the last HEOS music source (Spotify, radio, AirPlay …) continues; if there is nothing to resume, the *Power On Favorite* / *Power On Quick Select* slot is started (with the check and retry of 2.0.1-beta.1). If an input (TV, HDMI, optical …) was the last source, the device is only switched on as before – a receiver that was last used for TV doesn't start music. Until now Hybrid only switched the device on and the music had to be started separately (seen on a Denon Home Amp).
- Settings form and documentation: *Power On Favorite* and *Power On Quick Select* apply to HEOS CLI and Hybrid.
- Documentation ([Choosing a control protocol](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#choosing-a-control-protocol)): what the tile in the Home app means with HEOS CLI (playing) and Hybrid (switched on, also while paused) – important for automations that follow the device – and how switching on works with Hybrid.

## 2.0.1-beta.1 (2026-11-23)

### Fixed

- Switching on a HEOS CLI device with nothing to resume: the plugin now checks that the HEOS favorite / Quick Select slot actually starts playing and tries a second time if not (log: `… did not start, trying again.`). A Denon Home Amp that had been idle for several days confirmed the first start but stayed silent, and the Home app tile jumped back to *Off*. If it doesn't start at all, the log says so and the tile shows *Off*.
- The log message for *next* / *previous track* on a radio station or input no longer repeats the device name.

## 2.0.0 (2026-11-23)

Combines 2.0.0-beta.1 and 2.0.0-beta.2.

### Changed

- **New platform name `HeosMultiroomAudio`** (was `DenonHeosAudio`, the name of the original plugin; suggested in the Homebridge verification review, so the configurations of both plugins can't clash). New installations use the new name right away.
- **Updating from 1.x: your configuration keeps working.** The plugin still accepts `DenonHeosAudio` and logs a warning. Change the name once so the plugin's settings form shows your configuration again:
  1. Homebridge UI → **JSON Config in the main menu** (the editor for the whole `config.json`). **Not** the plugin's own settings or its *JSON Config* (⋮ on the plugin): they only look for the new name, don't show your configuration and offer an empty new one.
  2. In the plugin's block change only `"platform": "DenonHeosAudio"` to `"platform": "HeosMultiroomAudio"` – leave everything else, in particular `_bridge`.
  3. Save and restart with **Restart HB Service & UI** (the Homebridge UI caches the platform name for up to 24 hours).

  Child bridge, ports, devices and the pairing in the Home app stay the same. Details: [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name).

## 2.0.0-beta.2 (2026-11-23)

### Fixed

- Instructions for changing the platform name (log warning and [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name)): change it in **JSON Config in the main menu** of the Homebridge UI (the editor for the whole `config.json`). The plugin's own settings and *JSON Config* only look for the new name, don't show the existing configuration and offer an empty new one instead. Then restart with *Restart HB Service & UI* – the Homebridge UI caches the platform name of a plugin for up to 24 hours.

## 2.0.0-beta.1 (2026-11-23)

### Changed

- **New platform name `HeosMultiroomAudio`** (was `DenonHeosAudio`, the name of the original plugin; suggested in the Homebridge verification review, so the configurations of both plugins can't clash). **Existing configurations keep working:** the plugin still accepts `DenonHeosAudio` and logs a warning. Change it once so the settings form shows your configuration again – see [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name) (instructions corrected in 2.0.0-beta.2). Child bridge, ports and the pairing in the Home app stay the same. See [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name).

## 1.5.3 (2026-11-23)

Contains 1.5.3-beta.1: suggestions from the Homebridge verification review. The plugin is now **Verified by Homebridge**.

### Fixed

- Accessories that an older plugin version left in the Homebridge cache (when the devices were published on the bridge) were set up again but never published, so the device didn't appear. They are now removed from the cache at startup (log: `Removed … accessories of an older plugin version from the Homebridge cache`) and every device is published as TV accessory as usual. The Home app pairing stays the same.

### Changed

- README and troubleshooting: *AVR Control* and *Hybrid* keep a permanent connection on port 23; many receivers accept only one, which can lock out Home Assistant or another plugin. The troubleshooting page explains the options.
- README: *Verified by Homebridge* badge.

## 1.5.3-beta.1 (2026-11-23)

Suggestions from the Homebridge verification review.

### Fixed

- Accessories that an older plugin version left in the Homebridge cache (when the devices were published on the bridge) were set up again but never published, so the device didn't appear. They are now removed from the cache at startup (log: `Removed … accessories of an older plugin version from the Homebridge cache`) and every device is published as TV accessory as usual. The Home app pairing stays the same.

### Changed

- README and troubleshooting: *AVR Control* and *Hybrid* keep a permanent connection on port 23; many receivers accept only one, which can lock out Home Assistant or another plugin. The troubleshooting page explains the options.
- README: *Verified by Homebridge* badge.

## 1.5.2 (2026-11-23)

Contains 1.5.2-beta.1.

### Fixed

- Plugin verification checks of Homebridge: the settings schema declares the required fields of a device entry (name, serial number, IP address, protocol) as a list at object level, as JSON Schema defines it, instead of `required: true/false` on single fields. The settings form and the plugin behave as before.
- `package.json` declares that the plugin publishes its accessories over HAP (keyword `supports-hap`), as Homebridge UI 5.28 and later expect.

## 1.5.2-beta.1 (2026-11-23)

### Fixed

- Plugin verification checks of Homebridge: the settings schema declares the required fields of a device entry (name, serial number, IP address, protocol) as a list at object level, as JSON Schema defines it, instead of `required: true/false` on single fields. The settings form and the plugin behave as before.
- `package.json` declares that the plugin publishes its accessories over HAP (keyword `supports-hap`), as Homebridge UI 5.28 and later expect.



Combines the betas 1.5.1-beta.1 to 1.5.1-beta.8.

### Fixed

- Hybrid (e.g. Marantz Cinema 60): an input changed on the receiver itself (front panel, remote, HDMI-CEC) now shows up in the Home app. HEOS doesn't report such a change, AVR Control does; the plugin maps the AVR Control input (e.g. `AUX1`, `BD`, `GAME1`) to the device's HEOS input. For music sources (network, Bluetooth) the current source is read from HEOS.
- Homebridge UI: the window *Plugin Logs* stayed empty except right after a restart. The settings form now has a *Name* field (default `HEOS Multiroom-Audio`), which the UI uses to find the lines of this plugin; **open the plugin settings and save them once**. Without a name the plugin logs a hint at startup. The console log (`consoleLogEnabled`) uses the same prefix in the format the UI recognizes.
- *Next* / *previous track* on a source without tracks (radio station, input): the device refuses the command; this is now an info message in the log instead of an error with a stack trace.

### Changed

- Settings form and documentation explain the order when switching on a HEOS CLI speaker with nothing to resume: the *Power On Quick Select* slot takes precedence over the *Power On Favorite*; with both at 0 nothing is started.
- Shorter README, like in the other tplnet projects. The details moved into `docs/` on GitHub: [configuration](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md), [Apple Home](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/apple-home.md) (incl. the remote buttons without function), [troubleshooting](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/troubleshooting.md), development, releasing and testing (with the results of the device tests).

### Security

- New **malware scan**, like in the other tplnet projects: weekly, on every dependency change and before every release, [OSV-Scanner](https://google.github.io/osv-scanner/) checks all dependencies against the list of known malicious npm packages and [ClamAV](https://www.clamav.net/) scans the package as it is published and all installed dependencies. Any finding stops the release.
- All workflows install the dependencies with `npm ci --ignore-scripts`, so install scripts of dependencies never run in the build.

## 1.5.1-beta.8 (2026-11-19)

### Fixed

- Homebridge UI: the window *Plugin Logs* stayed empty except right after a restart. The UI only shows lines prefixed with the name from the plugin settings, and the settings had no name. The settings form now has a *Name* field (default `HEOS Multiroom-Audio`); open the plugin settings and save them once. Without a name the plugin logs a hint at startup. The console log (`consoleLogEnabled`) uses the same prefix in the format the UI recognizes.

## 1.5.1-beta.7 (2026-11-19)

### Fixed

- Hybrid (e.g. Marantz Cinema 60): an input changed on the receiver itself (front panel, remote, HDMI-CEC) now shows up in the Home app. HEOS doesn't report such a change, AVR Control does; the plugin maps the AVR Control input (e.g. `AUX1`, `BD`, `GAME1`) to the device's HEOS input. For music sources (network, Bluetooth) the current source is read from HEOS.
- *Next* / *previous track* on a source without tracks (radio station, input): the device refuses the command; this is now an info message in the log instead of an error with a stack trace.

### Changed

- Documentation: the *Back* / *Info* / arrow buttons of the Control Center remote have no function (TV menu buttons). Test results of the device tests added to the test checklist.

Contains the changes of 1.5.1-beta.6 (not published).

## 1.5.1-beta.6 (2026-11-19, not published)

### Changed

- Settings form and documentation explain the order when switching on a HEOS CLI speaker with nothing to resume: the *Power On Quick Select* slot takes precedence over the *Power On Favorite*; with both at 0 nothing is started.

No changes to the plugin code.

## 1.5.1-beta.5 (2026-11-19)

### Fixed

- Malware scan in the release run: with npm 12 the output of `npm pack --json` changed (object instead of list), so the scan couldn't find the package file and the release of 1.5.1-beta.4 stopped before publishing. The scan now takes the packed file itself. Contains the changes of the unpublished betas 1.5.1-beta.2 to 1.5.1-beta.4.

No changes to the plugin code.

## 1.5.1-beta.4 (2026-11-19, not published)

### Fixed

- Malware scan: faster and within the time limit of the release run – no full download of the virus signatures during the ClamAV installation (the cached copy only gets a small update), ClamAV scans in parallel processes. The release of 1.5.1-beta.3 stopped before publishing; this beta contains its changes and those of 1.5.1-beta.2.

No changes to the plugin code.

## 1.5.1-beta.3 (2026-11-19, not published)

### Fixed

- Malware scan: the virus signatures couldn't be downloaded on GitHub (freshclam is restricted to its system configuration), so the release of 1.5.1-beta.2 stopped before publishing. freshclam now runs with its system configuration, as in the other tplnet projects. Contains the changes of 1.5.1-beta.2 (not published).

No changes to the plugin code.

## 1.5.1-beta.2 (2026-11-19, not published)

### Security

- New **malware scan**, like in the other tplnet projects: weekly, on every dependency change and before every release, [OSV-Scanner](https://google.github.io/osv-scanner/) checks all dependencies against the list of known malicious npm packages and [ClamAV](https://www.clamav.net/) scans the package as it is published and all installed dependencies. Any finding stops the release. The release notes list the scan under "Checked for this release"; the README has a new badge.
- All workflows install the dependencies with `npm ci --ignore-scripts`, so install scripts of dependencies never run in the build.

No changes to the plugin code.

## 1.5.1-beta.1 (2026-11-19)

### Changed

- Shorter README, like in the other tplnet projects: what the plugin does, requirements, installation, a quick start, compatibility and security, privacy and a list of the documentation. The details moved into `docs/` on GitHub: [configuration](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md) (control protocols, setup, all options, inputs, languages, beta versions, switching), [Apple Home](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/apple-home.md), [troubleshooting](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/troubleshooting.md), development, releasing and testing.
- The package line of the README no longer mentions the former package name.

No changes to the plugin code.

## 1.5.0 (2026-11-19)

First regular version under the new name. Contains the changes of 1.4.1-beta.1 and 1.5.0-beta.1.

### Changed

- **New name: "Homebridge HEOS Multiroom-Audio (tplnet)"**, npm package `@tplnet/homebridge-heos-multiroom-audio` (before: `@tplnet/homebridge-denon-heos-audio`), repository `tplnet/homebridge-heos-multiroom-audio`. HEOS is the multiroom audio system of Denon and Marantz; the new name describes it better. Switching: uninstall the old package in the terminal and install the new one (see README, "Switching from @tplnet/homebridge-denon-heos-audio"). The platform name `DenonHeosAudio` and the configuration stay the same, the devices keep their pairing in Apple Home.
- New features and fixes are published as a **beta** first (npm dist-tag `beta`, offered by the Homebridge UI to users who run a beta) and become a regular version after they have been tested. The README explains how to install a beta and how to go back.
- npm description and keywords: more search terms (multiroom, multi-room, Denon HEOS, Marantz HEOS, Denon AVR, Marantz AVR, Siri, …).
- README: plugin icon at the top; troubleshooting: the port range is shared with other plugins (e.g. cameras), adding one moves the ports once (restart the home hub). SECURITY.md: reports are handled on a best-effort basis.

No changes to the functions of the plugin.

## 1.5.0-beta.1 (2026-11-19)

### Changed

- **New name: "Homebridge HEOS Multiroom-Audio (tplnet)"**, npm package `@tplnet/homebridge-heos-multiroom-audio` (before: `@tplnet/homebridge-denon-heos-audio`), repository `tplnet/homebridge-heos-multiroom-audio`. HEOS is the multiroom audio system of Denon and Marantz; the new name describes it better. Switching: uninstall the old package in the terminal and install the new one (see README, "Switching from @tplnet/homebridge-denon-heos-audio"). The platform name `DenonHeosAudio` and the configuration stay the same, the devices keep their pairing in Apple Home.
- npm description and keywords: more search terms (multiroom, multi-room, Denon HEOS, Marantz HEOS, Denon AVR, Marantz AVR, Siri, …).

No changes to the functions of the plugin.

## 1.4.1-beta.1 (2026-11-19)

First beta: from now on every change is published as a beta first and becomes a regular version after it has been tested.

### Changed

- Betas are published with the npm dist-tag `beta` (before: `next`), so the Homebridge UI offers newer betas to users who run a beta of this plugin. The README explains how to install a beta (Homebridge UI → *Manage Version*) and how to go back to the regular version; new badge with the current beta.
- README: plugin icon at the top (also on npm and in the Homebridge UI).
- SECURITY.md: reports are handled on a best-effort basis.

No changes to the plugin code.

## 1.4.0 (2026-11-18)

### Added

- Switching on can start a **Quick Select** slot of the device (the numbered buttons, e.g. 1–3 on a Denon Home 150, 1–6 on a Denon Home 300) instead of a HEOS favorite when the speaker has nothing to resume: new option *Power On Quick Select* (`powerOnQuickSelect`, HEOS CLI only, 0 = use the HEOS favorite). At startup the plugin warns if the slot doesn't exist on the device; the debug log shows its name.

### Changed

- *Power On Favorite* accepts up to 200, the maximum number of favorites in the HEOS app. Its description explains that the number is the position in the favorite list of the HEOS app (*Music → Favorites*).

## 1.3.4 (2026-11-18)

### Fixed

- The settings form no longer shows "Config validation failed" because of an empty entry it adds by itself (e.g. an empty input). Lists start empty, and inputs without input ID or name are ignored by the plugin.

### Changed

- *Power On Favorite* is a number field instead of a slider in the settings form.
- At startup the plugin checks the power on favorite against the favorites in the HEOS app (HEOS CLI devices) and warns if it doesn't exist or if there are no favorites. The name of the favorite is shown in the debug log.

## 1.3.3 (2026-11-18)

### Changed

- Clearer settings form in the Homebridge UI: discovery options at the top, the manual devices in their own expandable section with the settings of each device grouped into *Volume*, *Switching on (HEOS CLI)* and *Inputs*, console log options under *Troubleshooting*. Also in the German form.
- Settings form texts: "HEOS CLI" spelled correctly, the volume limit field has a title, clearer descriptions of the device list and the volume step size; Marantz devices are no longer left out ("Add your Denon devices here").
- Removed the unused option "Selectable playing sources" from the settings form (it had no effect).
- Releases are blocked only by vulnerabilities in the runtime dependencies, like in the other tplnet projects; findings in development tools are reported.

### Fixed

- Console log (`consoleLogEnabled`) without a log level no longer stays silent; it uses `debug`, like the default in the settings form.

## 1.3.2

### Fixed

- Devices no longer show "No Response" in Apple Home after a Homebridge restart because their port changed. Every device now gets the same port at every start (as long as the same devices are there): the devices of the start – manual ones and the ones found by the discovery within the first 10 seconds – are published together, sorted by serial number. Before, the order depended on which device answered first, so the ports were shuffled and Apple Home sometimes kept connecting to the old port. Devices found later are published right away.
- With device discovery enabled, the devices appear in Apple Home about 10 seconds after the start.

### Changed

- README: troubleshooting for "No Response" after a restart (restart only the child bridge, check the announced port with `dns-sd`).

The ports are assigned once in the new order after updating; afterwards they stay the same.

## 1.3.1

### Changed

- Shorter log at startup: the details of each discovered device ("Found Denon / Marantz device …", about 8 lines per device) and the notes about manually configured or excluded devices are only written to the debug log. The device overview lists all devices with their status; "Automatically adding discovered device …" stays in the normal log.

## 1.3.0

### Added

- Device overview in the log: about 30 seconds after the start, a table lists every device found in the network and every manually configured device with its status – *added automatically*, *added manually* (or *not found in the network*) or *not added* with the reason (automatic adding disabled, excluded, not reachable, no supported protocol). Devices found later lead to an updated overview.

### Changed

- README: disclaimer (private hobby project, AI-assisted development, use at your own risk, best-effort support).

## 1.2.7

### Changed

- README: router-neutral instructions for a fixed IP address, corrected Home app usage (tap the tile; the volume is changed with the Remote in Control Center, the Home app has no volume slider for TV accessories), "Nintendo Switch" in the input example.
- Release notes of GitHub releases are taken from `CHANGELOG.md`, like in homebridge-tahoma. They also list what was checked for the release (newest Homebridge release, `npm audit`, tests, supported Node.js and Homebridge versions) and link to the changelog. `npm version` refuses to run without a changelog section; a new workflow fills existing releases.

No changes to the plugin code.

## 1.2.6

### Added

- German settings form in the Homebridge UI (`schemas/config.schema.de.json`), shown when the UI language is set to Deutsch. A test keeps the fields, defaults and limits identical to the English form. The README lists the supported languages.

## 1.2.5

### Fixed

- The speaker part (volume, mute) is now linked to the TV, as Apple recommends for TV accessories. The Home app no longer shows it as a separate speaker tile. If an existing speaker tile remains, restart Homebridge; if it is still there, remove it in the Home app (the TV tile keeps working).

### Security

- Automatic discovery only fetches the device description from the device that answered the search. A manipulated answer can no longer make the plugin fetch another (e.g. external) address.

### Changed

- New README section "Privacy": the plugin collects no data and only talks to the HEOS devices in the local network.
- Clearer debug messages for the protocol check, e.g. "AVR Control (port 23) not available (connection refused)" instead of "error for … ECONNREFUSED".

## 1.2.4

### Changed

- Shorter npm description without the fork notice, so the search results in the Homebridge UI show the supported devices and features. The fork is mentioned at the top of the README and in the credits.

1.2.3 was not published on npm; its changes are included in 1.2.4.

## 1.2.3

### Changed

- Easier to find in the plugin search of the Homebridge UI: new display name *Homebridge Denon & Marantz HEOS (tplnet)*, a description that names the supported devices and features, and more keywords (Denon Home, Home Amp, Marantz Cinema, AV receiver, amplifier, soundbar, Apple Home).
- Documentation: *Apple Home* instead of *HomeKit*; *Compatibility and security* section and badges; troubleshooting for devices that appear offline in the Homebridge UI.

### Security / CI

- Weekly *Compatibility & CVE check* with homebridge@latest and @beta on Node.js 22, 24 and 26, Dependabot for dependency updates.

## 1.2.2

### Fixed

- The tile in the Homebridge UI / Home app no longer jumps back to "off" while switching on takes a few seconds: HomeKit gets the answer immediately and switching continues in the background. If switching fails, the tile shows the real state again and the error is logged.
- A radio station that needs a few seconds to buffer is no longer replaced by the power on favorite: the plugin now waits up to 8 seconds (before: 3) for playback to start.

## 1.2.1

### Fixed

- When switching on took a few seconds (e.g. while the power on favorite was being started), the tile briefly showed "off" before it switched to "on". The requested state is now reported from the moment of the tap, and intermediate states of the device are ignored until switching has finished.
- The player list was requested twice per device at startup.

## 1.2.0

### New

- **Control protocol check at startup:** the plugin checks which protocols a device supports. If the configured protocol isn't supported (e.g. *Hybrid* or *AVR Control* on a Denon Home speaker), it uses a supported one and logs a warning with what to change, instead of the device showing "No Response". A device configured with *HEOS CLI* that also supports AVR Control gets a hint that *Hybrid* is possible. Devices that are switched off at startup keep their configuration.
- The plugin settings explain which devices support which protocol.

### Changed

- The protocol support of a device is checked on both ports in parallel (faster startup if a device is offline).

## 1.1.2

### Fixed

- Switching on (HEOS CLI) also starts the HEOS favorite when the speaker reports "paused" but has nothing to play: if the current media is empty, or if the speaker accepts the play command but playback doesn't start within 3 seconds. Seen on a Denon Home Amp after a streaming session.

## 1.1.1

### Changed

- Switching on a speaker that is already playing no longer sends an unnecessary play command.
- Starting the power on favorite is shown in the normal log (not only in the debug log), e.g. `Nothing to resume, starting HEOS favorite 1.`

### Documentation

- README: a HEOS favorite is required for switching on without a source; fixed ports and the *Ciao* mDNS advertiser help if devices appear offline in the Homebridge UI after restarts.

## 1.1.0

### New

- **Switching on always plays something (HEOS CLI):** if a speaker has nothing to resume (no active source, e.g. after a restart) or refuses to resume, the first HEOS favorite is started. This makes switching on via scenes and automations reliable. Configurable per device with `powerOnFavorite` (number of the favorite, 0 = disabled).

### Fixed

- After switching on or off, the tile could briefly jump back to the old state, because devices report the old state for a moment. The new state is now kept for a few seconds, unless the device reports a different change (e.g. from the HEOS app).

## 1.0.1

### Changed

- Releases are built by GitHub Actions and staged on npm with Trusted Publishing and provenance: every version on npm can be traced back to the GitHub commit it was built from, and it only becomes public after approval with 2FA / passkey. Before staging, the workflow checks for known vulnerabilities (`npm audit`) and runs the tests and a compatibility test with the latest Homebridge release.
- A release is a single command (`npm version x.y.z`); the GitHub release is created automatically with the notes from this changelog ([RELEASING.md](RELEASING.md)).
- CI also tests with Node.js 26.

No changes to the plugin itself.

## 1.0.0

First release of the fork as `@tplnet/homebridge-denon-heos-audio`.
Tested with Denon Home 150, Denon Home 250, Denon Home Amp and Marantz Cinema 60 on Homebridge 2.5.0 (and 1.11.4 in automated tests).

### New

- **Automatic setup:** discovered devices can be added automatically (`autoAddDiscoveredDevices`), with their HEOS name and the best control protocol (Hybrid if supported). Manually configured devices are not affected; single devices can be excluded (`excludedSerialNumbers`).
- **Inputs read from the device:** with HEOS CLI and Hybrid, the plugin asks the device for its inputs and shows exactly those, with the names set on the device. Before, every device got about 66 input entries.
- **Marantz support** in device discovery.
- New device discovery that only asks for HEOS devices, searches every 2 minutes and restarts itself after network errors.
- Step-by-step guide for adding a device to Apple Home, troubleshooting and a manual test checklist ([TESTING.md](TESTING.md)).

### Fixed

- Homebridge could crash on unexpected or malformed messages from a device (unhandled errors / promise rejections).
- Devices with a **negative HEOS player id** (common, e.g. `pid=-1234567890`) did not react at all: all their responses were discarded.
- The HEOS play state `unknown` (device without active source) was treated as an error, so the power state was shown wrongly.
- Failed HEOS commands were not recognised (`result` field) and always ran into the timeout.
- Device discovery stopped forever after the first error of any UPnP device in the network; it could also exhaust the open files of the process (`EMFILE`).
- Volume limit 0 was ignored; `setVolume` errors were not reported; the play/pause lock could stay set forever.
- The plugin configuration form in the Homebridge UI could stick to the mouse pointer after using a dropdown.
- Timers and sockets were not cleaned up; circular module imports.

### Changed

- Package name `@tplnet/homebridge-denon-heos-audio` (the platform name `DenonHeosAudio` and existing configurations are unchanged).
- Requires Node.js 22.12+, 24 or 26 (like Homebridge 2.5).
- Removed the generic SSDP library; fewer dependencies.
- Discontinued streaming services (Rhapsody, Rdio, MoodMix, Juke) removed.
- License stated as GPL-3.0 in `package.json`, matching the `LICENSE` file of the original project.

### Security

- All dependencies updated; `npm audit`: 0 known vulnerabilities.
- CI checks vulnerabilities (CVEs) and compatibility with the latest Homebridge on every push and weekly.

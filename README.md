<p align="center">
  <img src="https://raw.githubusercontent.com/tplnet/homebridge-heos-multiroom-audio/main/docs/images/icon.png" width="128" alt="Homebridge HEOS Multiroom-Audio icon">
</p>

# Homebridge HEOS Multiroom-Audio (tplnet)

[![verified-by-homebridge](https://img.shields.io/badge/homebridge-verified-blueviolet?color=%23491F59&style=flat)](https://github.com/homebridge/homebridge/wiki/Verified-Plugins)
[![npm](https://img.shields.io/npm/v/@tplnet/homebridge-heos-multiroom-audio)](https://www.npmjs.com/package/@tplnet/homebridge-heos-multiroom-audio)
[![CI](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/ci.yml)
[![Compatibility & CVE check](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/compat.yml/badge.svg)](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/compat.yml)
[![Malware scan](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/malware.yml/badge.svg)](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/malware.yml)
[![CodeQL](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/codeql.yml/badge.svg)](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/tplnet/homebridge-heos-multiroom-audio/badge)](https://scorecard.dev/viewer/?uri=github.com/tplnet/homebridge-heos-multiroom-audio)
[![npm beta](https://img.shields.io/npm/v/@tplnet/homebridge-heos-multiroom-audio/beta?label=beta)](https://www.npmjs.com/package/@tplnet/homebridge-heos-multiroom-audio?activeTab=versions)
[![License](https://img.shields.io/npm/l/@tplnet/homebridge-heos-multiroom-audio)](LICENSE)

Package: [`@tplnet/homebridge-heos-multiroom-audio`](https://www.npmjs.com/package/@tplnet/homebridge-heos-multiroom-audio)

**HEOS** is the multiroom audio system of **Denon** and **Marantz**. This plugin brings your HEOS speakers, amplifiers and AV receivers – e.g. Denon Home, Denon Home Amp, Marantz Cinema, Denon AVR – into Apple Home.

Each device appears in the Home app with a speaker or receiver icon and the controls of a TV, so you can:

- switch it on and off
- change the volume and mute it
- pick an input (HDMI ARC, optical, AUX, …)
- play, pause and skip tracks with the Remote in Control Center
- start your HEOS favorites (radio stations) and Quick Selects (e.g. a station or a playlist) with switches of their own – also with Siri, in scenes and automations

**What makes it easy**

- **Automatic setup:** finds your devices, their inputs and the right control protocol
- **Always in sync:** changes made in the HEOS app or on the device show up in Apple Home
- **Local:** no cloud, no HEOS login, no data collection
- **Clear settings page:** everything can be set in the Homebridge UI, in English and German – including a volume limit per device

> This plugin is based on [homebridge-denon-heos-audio](https://github.com/hov3rcraft/homebridge-denon-heos-audio) by hov3rcraft – thank you! What has changed since then is in the [changelog](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/CHANGELOG.md).

<table>
  <tr>
    <td width="33%" valign="top"><a href="https://raw.githubusercontent.com/tplnet/homebridge-heos-multiroom-audio/main/docs/images/settings-form.png"><img src="https://raw.githubusercontent.com/tplnet/homebridge-heos-multiroom-audio/main/docs/images/settings-form.png" alt="Plugin settings, tab Settings: name, Device discovery, Add discovered devices automatically, cards of the devices set up manually, excluded devices"></a></td>
    <td width="33%" valign="top"><a href="https://raw.githubusercontent.com/tplnet/homebridge-heos-multiroom-audio/main/docs/images/settings-devices.png"><img src="https://raw.githubusercontent.com/tplnet/homebridge-heos-multiroom-audio/main/docs/images/settings-devices.png" alt="Plugin settings, tab Devices in the network: a card per example device with model, protocol, IP address, serial number, coloured status and the buttons Edit, Exclude and Include again"></a></td>
    <td width="33%" valign="top"><a href="https://raw.githubusercontent.com/tplnet/homebridge-heos-multiroom-audio/main/docs/images/readme-switches.png"><img src="https://raw.githubusercontent.com/tplnet/homebridge-heos-multiroom-audio/main/docs/images/readme-switches.png" alt="Plugin settings, tab Switches: the opened example device Office with its Quick Selects and a HEOS favorite, each with its name in Apple Home"></a></td>
  </tr>
  <tr>
    <td align="center"><b>Settings:</b> how it works</td>
    <td align="center"><b>Devices:</b> what was found</td>
    <td align="center"><b>Switches:</b> your stations</td>
  </tr>
</table>

> **Note:** Private hobby project, developed in spare time with the help of AI tools. Use at your own risk; support is best effort. See the [disclaimer](#disclaimer).

## Contents

- [Which devices work?](#which-devices-work)
- [Requirements](#requirements)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Compatibility and security](#compatibility-and-security)
- [Privacy](#privacy)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Disclaimer](#disclaimer)
- [License and credits](#license-and-credits)

## Which devices work?

Any Denon or Marantz device with **HEOS** and/or the network control protocol **AVR Control** (Telnet port 23). The plugin talks to it directly in your local network – without the cloud, and it doesn't need your HEOS login.

| Device used for testing | Type | Recommended protocol |
| --- | --- | --- |
| Denon Home 150 / 250 | Smart speaker | HEOS CLI (on / off = play / stop) |
| Denon Home Amp | Streaming amplifier | Hybrid (real standby) |
| Marantz Cinema 60 | AV receiver | Hybrid (real standby) |

Receivers without HEOS use *AVR Control*. The plugin finds your devices and recommends the protocol – see [Choosing a control protocol](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#choosing-a-control-protocol).

## Requirements

- Homebridge 1.8 or newer (2.x supported, tested with Homebridge 2.6), Node.js 22.12+, 24 or 26
- The devices are in the same network as Homebridge (no VLAN or guest network separation)
- At least one favorite in the HEOS app (*Music → Favorites*, e.g. a radio station): it starts when a device is switched on and has nothing to resume
- *AVR Control* and *Hybrid*: many receivers accept only [one connection on port 23](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/troubleshooting.md#another-app-cant-connect-to-the-receiver-port-23), so another app such as Home Assistant can be locked out

## Installation

In the Homebridge UI, go to **Plugins**, search for *HEOS* or `@tplnet/homebridge-heos-multiroom-audio`, click **Install** and restart Homebridge. Running it on a [child bridge](https://github.com/homebridge/homebridge/wiki/Child-Bridges) is recommended.

Or in the terminal, in the Homebridge storage directory (e.g. `/var/lib/homebridge`, on a Synology NAS `/volume1/homebridge`):

```bash
npm install @tplnet/homebridge-heos-multiroom-audio
```

- **Updating from 1.x or 2.x:** the platform name must be `HeosMultiroomAudio`, the old `DenonHeosAudio` no longer works since 3.0.0 – see [Platform name](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#platform-name).
- <a id="switching-from-tplnethomebridge-denon-heos-audio"></a>**Switching** from `@tplnet/homebridge-denon-heos-audio` or the original `homebridge-denon-heos-audio`: remove the old package first – see [Switching from another package](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#switching-from-another-package).
- **Trying new features early:** [Beta versions](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#beta-versions).

## Quick start

1. In the plugin settings, turn on **Device discovery** and **Add discovered devices automatically**, save and restart Homebridge.
2. Add each device to the Home app once: **Plugins** → **⋮** on this plugin → **External Accessories**, choose the device and scan its QR code with the Home app – [step by step](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/apple-home.md).

That's it. To change a device (name, protocol, inputs, volume limit), open the tab **Devices in the network** in the plugin settings and click **Edit**. Devices can also be set up by hand, without the discovery. A fixed IP address (DHCP reservation in the router) is optional while the discovery is on. All options: [Configuration](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md).

**Quick Selects and favorites as switches:** on the tab **Switches** of the plugin settings, the Quick Selects of a device and your HEOS favorites can become [switches in Apple Home](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/apple-home.md#quick-select-switches), for the Home app, Siri, scenes and automations.

> **Tip:** The Home app first puts the switches into the tile of the speaker. To get a tile for each of them, open the settings of the speaker in the Home app and tap **Show as Separate Tiles**.

## Compatibility and security

Kept compatible with the **newest Homebridge release** and free of **known vulnerabilities (CVEs)** and **malware** – checked automatically every week, on every dependency change and before every release:

- **Homebridge:** started with the latest and the beta version on Node.js 22, 24 and 26, with simulated devices; on every code change also with Homebridge 1.x
- **CVEs:** `npm audit`; a known vulnerability in a runtime dependency blocks the release
- **Malware:** OSV-Scanner and ClamAV; install scripts of dependencies never run in the build
- **Code analysis:** CodeQL and OpenSSF Scorecard
- **Updates:** Dependabot, weekly
- **Releases:** signed, npm Trusted Publishing with provenance, each version approved by the maintainer; GitHub Actions pinned to fixed versions

Details: [Security and privacy](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/security-and-privacy.md). Found a security issue? Please report it privately, see [SECURITY.md](SECURITY.md).

## Privacy

**The plugin does not collect any data and does not send anything to the internet:** no telemetry, no analytics, no crash reports, no cloud service.

- It only talks to your HEOS devices in the local network.
- It writes no files of its own; names, IP addresses and serial numbers stay in your Homebridge configuration and log.
- Its runtime dependencies don't go online either.

Which connections it uses: [Security and privacy](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/security-and-privacy.md#privacy).

## Documentation

- [Configuration](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md) – setup step by step, the plugin settings, control protocols, inputs, all options, languages, beta versions, switching from another package
- [Apple Home](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/apple-home.md) – adding a device step by step, using it in the Home app, switches for Quick Selects and favorites
- [Troubleshooting](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/troubleshooting.md) – common problems, debug log, reporting a problem
- [Security and privacy](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/security-and-privacy.md) – all checks in detail, network connections of the plugin
- [Development](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/development.md) – building, tests, protocol specifications
- [Releasing](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/releasing.md) and [testing](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/testing.md) – for maintainers
- [Changelog](CHANGELOG.md)

## Contributing

You can help to support more devices, also without programming:

- **Tell us what works:** the device model is the most important part, especially for devices the maintainer does not have (other HEOS speakers, soundbars, AV receivers). Use the [device report](https://github.com/tplnet/homebridge-heos-multiroom-audio/issues/new?template=2_device_report.yml).
- **Send a debug log** of a device that is not found or behaves wrongly, see [Reporting a problem](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/troubleshooting.md#reporting-a-problem).
- **Test a beta** and tell us whether your devices still work, see [Beta versions](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/configuration.md#beta-versions).
- **Contribute code:** see [Development](https://github.com/tplnet/homebridge-heos-multiroom-audio/blob/main/docs/development.md). Please open an issue before a larger change.

All reports and requests: <https://github.com/tplnet/homebridge-heos-multiroom-audio/issues>. There is no guarantee that a request will be implemented, see the [disclaimer](#disclaimer).

## Disclaimer

This is a private development project. It exists to keep the plugin compatible with current Homebridge releases, to apply security updates, to add features and to fix bugs.

- It is developed in spare time and with the help of AI tools. Every change goes through the automated checks described under [Compatibility and security](#compatibility-and-security) and is tested with real devices where possible, but mistakes can still happen.
- **Use at your own risk.** The plugin is provided as is, without any warranty (see the [GPL-3.0 license](LICENSE)).
- Questions, bug reports and feature requests are welcome and are handled on a best-effort basis. There is no guaranteed response time and no guarantee that a request will be implemented.
- This project is not affiliated with or endorsed by Denon, Marantz, Apple or the Homebridge project. All product names are trademarks of their respective owners.

## License and credits

[GNU General Public License v3.0](LICENSE), like the original project. Original plugin by [hov3rcraft](https://github.com/hov3rcraft) – thank you! Fork maintained by [tplnet](https://github.com/tplnet).

# Security and privacy

[← Back to the README](../README.md)

## Compatibility and security

This plugin is kept compatible with the **newest Homebridge release** and free of **known vulnerabilities (CVEs)** and **malware**:

- **Weekly and on every dependency change** the [Compatibility & CVE check](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/compat.yml) workflow
  - runs `npm audit` – any known vulnerability in the runtime dependencies fails the check,
  - builds the plugin and starts it with **homebridge@latest** and **homebridge@beta** on Node.js 22, 24 and 26 with simulated HEOS and AVR Control devices (`npm run smoke`): the plugin must load, be accepted as compatible (`engines`), connect to the devices, read their inputs and run without errors, HAP warnings or deprecation warnings.
- **On every push** the [CI](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/ci.yml) workflow runs lint, the unit tests and the smoke test, also with **Homebridge 1.x** (on Node.js 22 and 24).
- **Every release** runs the same CVE, malware and Homebridge checks before the version is staged on npm – a release with a known vulnerability, malware or an incompatibility is not published.
- **Malware scan** ([workflow](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/malware.yml), weekly, on every dependency change and before every release): [OSV-Scanner](https://google.github.io/osv-scanner/) checks all dependencies against the list of **known malicious npm packages**, and [ClamAV](https://www.clamav.net/) scans the package as it is published plus all installed dependencies for **malware**. Dependencies are installed with `npm ci --ignore-scripts`, so their install scripts never run in the build.
- **Dependabot** opens weekly pull requests for dependency and GitHub Actions updates.
- **Code analysis:** [CodeQL](https://github.com/tplnet/homebridge-heos-multiroom-audio/actions/workflows/codeql.yml) checks the code for typical security problems on every change and weekly; [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/tplnet/homebridge-heos-multiroom-audio) rates the security practices of the project.
- **Build and release chain:** all GitHub Actions are pinned to a fixed version (commit), every workflow gets read-only access unless it needs more, `npm audit signatures` verifies the registry signatures and provenance of all dependencies, and releases are published with npm Trusted Publishing and provenance – each version is staged and only goes live after the maintainer approves it. Release tags can only be created by the maintainer.
- **Signed releases** (since 3.1.1-beta.5): the package and its signed build provenance are attached to each [GitHub release](https://github.com/tplnet/homebridge-heos-multiroom-audio/releases). It is the same file as on npm. The signature (GitHub / Sigstore) shows that the file was built from this repository by the publish workflow. To check it with the [GitHub CLI](https://cli.github.com): `gh attestation verify <file>.tgz --repo tplnet/homebridge-heos-multiroom-audio`

Found a security issue? Please report it privately via GitHub (*Security* → *Report a vulnerability*) instead of a public issue, see [SECURITY.md](../SECURITY.md).

## Privacy

**The plugin does not collect any data and does not send anything to the internet.** There is no telemetry, no analytics, no crash reporting and no cloud service.

It only talks to your HEOS devices in the local network:

| Connection | Target | Purpose |
| --- | --- | --- |
| SSDP search (UDP 1900, multicast) | local network | find HEOS devices (automatic setup, and when the tab *Devices in the network* or *Switches* of the plugin settings is opened) |
| HTTP (device description, port 60006) | the device itself | name, model, serial number, firmware |
| TCP 1255 (HEOS CLI) / TCP 23 (AVR Control) | the device itself | control: power, volume, mute, inputs, play/pause, Quick Selects and HEOS favorites |

- Device descriptions are only fetched from the device that answered the search, never from another address it names.
- The plugin writes no files of its own. Device names, IP addresses and serial numbers are kept only in your Homebridge configuration and the local Homebridge log.
- The tabs *Devices in the network* and *Switches* of the plugin settings search the network only when you open them; they use the same search and checks as the plugin.
- The plugin doesn't need your HEOS login. For the favorite switches it asks the device whether it is signed in to a HEOS account; the user name in the answer is neither stored nor written to the log.
- The runtime dependencies (`@homebridge/plugin-ui-utils`, `@xmldom/xmldom`, `async-mutex`) have no network access (`@homebridge/plugin-ui-utils` only connects the settings page to the Homebridge UI).
- Only Homebridge itself and the Homebridge UI go online (e.g. to check npm for plugin updates); the plugin doesn't.

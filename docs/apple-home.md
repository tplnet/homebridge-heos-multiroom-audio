# Apple Home

[← Back to the README](../README.md)

- [Adding a device (step by step)](#adding-a-device-step-by-step)
- [Using it in the Home app](#using-it-in-the-home-app)

## Adding a device (step by step)

Apple Home allows only one TV per bridge. That's why every device is published as its **own accessory**. It does **not** appear in the Home app automatically together with your other Homebridge accessories, so you have to add each device once.

**Before you start**

- Your iPhone or iPad is in the **same Wi-Fi network** as Homebridge.
- Homebridge is running and the log shows a line like this for each device:
  `Please add [Patio Music BF75] manually in Home app. Setup Code: 031-45-154`
  The setup code is the **PIN of the bridge that runs the plugin** (the child bridge PIN, if you use a child bridge).

**Steps (with the QR code – the easiest way)**

The Homebridge UI shows a QR code for every device. It is not the QR code on the status page of the Homebridge UI – that one belongs to the bridge, not to a speaker.

1. In the Homebridge UI, open **Plugins**, click **⋮** on this plugin and choose **External Accessories**.
2. Choose the device under **Accessory**, e.g. *Office F20C*. A device that isn't in the Home app yet shows *Not Paired*.
3. On the iPhone, open the **Home** app, tap **+** (top right) and choose **Add Accessory**.
4. Scan the QR code on the screen.
5. The Home app says that the accessory is not certified. Tap **Add Anyway**. This is normal for Homebridge.
6. Choose the **room** and tap **Continue**.
7. Keep or change the **name** and tap **Continue**.
8. The Home app may ask about the TV inputs. Leave them as they are and tap **Continue**. You can rename or hide inputs later.
9. Tap **Done**.

<details>
<summary>Screenshots: the menu and the QR code of a device</summary>

<img src="images/apple-home-menu.png" width="400" alt="Homebridge UI, Plugins: the menu of the plugin with the entry External Accessories">

<img src="images/apple-home-qr.png" width="600" alt="Homebridge UI, External Accessories: the device Office selected, its QR code and setup code, status Not Paired">

</details>

**Steps (without the QR code)**

For example if you can't scan the screen.

1. Open the **Home** app.
2. Tap **+** (top right) and choose **Add Accessory**.
3. Tap **More options…** at the bottom.
4. Wait a moment until the device appears with a speaker or receiver icon, e.g. *Patio Music BF75*. Tap it.
5. The Home app says that the accessory is not certified. Tap **Add Anyway**. This is normal for Homebridge.
6. Enter the **setup code** from the log (or from *External Accessories*), e.g. `031-45-154`.
7. Choose the **room** and tap **Continue**.
8. Keep or change the **name** and tap **Continue**.
9. The Home app may ask about the TV inputs. Leave them as they are and tap **Continue**. You can rename or hide inputs later.
10. Tap **Done**.

Repeat these steps for every device. You only have to do it once per device. Updates of the plugin and Homebridge restarts keep the pairing.

**Afterwards**

- Devices added with version 3.0.1 or older change from the TV icon to the new one by themselves after the update (speaker for Denon Home speakers and other *HEOS CLI* devices, audio receiver for the Home Amp and AV receivers); they stay paired. If a device keeps the TV icon, close the Home app completely and open it again.
- Tap the tile to switch the device on or off and to choose an input.
- The Home app has no volume slider for TV accessories. Change the volume with the **Remote** in Control Center: select the device at the top of the Remote and press the iPhone's volume buttons. The Remote also plays/pauses and skips tracks.
- If you configured inputs, you can hide or rename them in the device settings under **Inputs**.

**The device does not appear in step 4 (without the QR code), or scanning doesn't find it?**

- Wait up to a minute and make sure the iPhone is in the same network.
- Check the Homebridge log for the `Please add [...] manually in Home app` line. No line means the device was not set up (check the configuration and the log for errors).
- On some systems (e.g. Synology NAS, Docker) the default network advertiser doesn't work reliably. In the Homebridge UI go to **Settings → mDNS Advertiser**, choose **Ciao** (or **Avahi**), restart and try again.
- The device was paired before and removed from the Home app in the meantime: restart Homebridge and try again.

## Using it in the Home app

| Action | What happens |
| --- | --- |
| Power button | Power on / standby (AVR Control, Hybrid) or play / stop (HEOS CLI). With HEOS CLI and Hybrid, switching on resumes the last music source; if there is none, the first HEOS favorite is started (see `powerOnFavorite`). With Hybrid, if an input (TV, HDMI, optical …) was the last source, the device is only switched on. |
| Input picker | Switches the input |
| Control Center → Remote → volume buttons on your iPhone | Volume up / down by `volumeStepSize` |
| Remote → centre button / play-pause | Play / pause (HEOS CLI, Hybrid) |
| Remote → left / right | Previous / next track (HEOS CLI, Hybrid) |
| Remote → *Back*, *Info*, up / down | No function (TV menu buttons; a speaker has no menu) |
| Siri, scenes and automations | Power and inputs |
| Homebridge UI (*Speaker* tile) or apps that show all accessory settings (e.g. Eve, Controller for HomeKit) | Set the volume directly, mute / unmute |

## Quick Select switches

The Quick Selects of a device (the numbered buttons, *Smart Select* on Marantz receivers) can be switches in Apple Home. Turn them on in the plugin settings on the tab *Switches*, save and restart the plugin. The switches belong to the device that is already in Apple Home, nothing has to be added again.

- **On** plays the Quick Select; a device in standby is switched on for it. **Off** switches the device off.
- The switch is on while its Quick Select is playing and goes off when something else is played. For music services such as Spotify the plugin only sees the service, not the playlist.
- A Quick Select started with the button on the device or in the HEOS app doesn't switch the switch on.
- The volume stays as it is (tested with a Denon Home 150).

See also [Names, Siri and tiles](#names-siri-and-tiles).

## Favorite switches

The radio stations in your HEOS favorites can be switches too. In the plugin settings on the tab *Switches*, open a device, click **Add favorite** and tap **+** for each station, then save and restart the plugin. The favorites themselves are managed in the HEOS app.

- **On** plays the station; a device in standby is switched on for it. **Off** switches the device off.
- The switch is on whenever its station is playing on this device, no matter whether it was started with the switch, in the HEOS app or with a button. Keep this in mind for automations: "when the switch turns on" is triggered then, too.
- The switch remembers the station, so the order of the favorites doesn't matter. If you remove the station from the favorites, the switch no longer starts anything: Apple Home shows an error and the log tells why.
- The device has to be signed in to your HEOS account. The device loads the list of the favorites from there over the internet: if that fails for once, the plugin uses the list it read before.
- If the same station is also a Quick Select with a switch, both can be on at the same time. Switching one of them off switches the device off, and so the other one, too.

## Names, Siri and tiles

This applies to the switches of the Quick Selects and of the favorites.

- **Names:** the plugin suggests the name of the Quick Select or station followed by the device, e.g. *Radio One Kitchen*. Every name can be changed; put what tells the switches apart first, because the Home app cuts off long names. After saving and restarting, the Home app shows the new name by itself.
- **Siri:** say the name of the switch, e.g. *"Hey Siri, turn on Radio One Kitchen"*. If Siri plays something in its own music player instead, choose another name, e.g. with *HEOS* in it, and avoid the word *music*.
- **Separate tiles:** the Home app first puts the switches into the tile of the device; its settings then show several accessories, and one state for each of them (e.g. *Off • Off • Off*). To get a tile for each switch, open the settings of the device in the Home app and tap **Show as Separate Tiles**. After that you can choose for each switch whether it appears in the Home view or in the favorites.

import type { API } from "homebridge";

import { DenonAudioPlatform } from "./platform.js";
import { PLATFORM_NAME } from "./settings.js";

/**
 * This method registers the platform with Homebridge
 */
export default (api: API) => {
  // the platform name of version 1.x ("DenonHeosAudio") is no longer registered since 3.0.0
  api.registerPlatform(PLATFORM_NAME, DenonAudioPlatform);
};

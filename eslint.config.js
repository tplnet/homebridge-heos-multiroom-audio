import globals from "globals";
import pluginJs from "@eslint/js";
import tseslint from "typescript-eslint";


export default [
  { languageOptions: { globals: globals.browser } },
  { files: ["test/**/*.js", "scripts/**/*.mjs"], languageOptions: { globals: globals.node } },
  // the page of the plugin settings gets this object from the Homebridge UI
  { files: ["homebridge-ui/public/**/*.js"], languageOptions: { globals: { homebridge: "readonly" } } },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "no-empty": "off",
      "@typescript-eslint/no-explicit-any": "off"
    }
  }
];
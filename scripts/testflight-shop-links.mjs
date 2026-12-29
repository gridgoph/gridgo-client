import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

// EAS makes its own copy of the checkout. Change the disposable runner's
// config before Expo reads it so the archive and runtime check agree.
if (process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_REF !== "refs/heads/dev") {
  throw new Error("Browser shop links are only available to dev builds in Actions.");
}

const config = JSON.parse(readFileSync("app.json", "utf8"));
const ios = config.expo?.ios;
if (
  ios?.bundleIdentifier !== "ph.gridgo.client" ||
  !isDeepStrictEqual(ios.associatedDomains, ["applinks:gridgo.talasora.com"])
) {
  throw new Error("Check the client bundle and its associated domains before changing signing.");
}
delete ios.associatedDomains;
writeFileSync("app.json", JSON.stringify(config, null, 2) + "\n");
console.log("This dev build opens shop links in Safari. The in-app scanner remains available.");

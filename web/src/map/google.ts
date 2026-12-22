import { importLibrary, setOptions } from "@googlemaps/js-api-loader";

let configured = false;

/** Load the Maps JS "maps" library once per page, whichever map asks first. */
export async function loadMaps(apiKey: string) {
  if (!configured) {
    setOptions({ key: apiKey, v: "weekly", region: "ZA" });
    configured = true;
  }
  return importLibrary("maps");
}

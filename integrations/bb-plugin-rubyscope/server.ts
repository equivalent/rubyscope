// bb-plugin-rubyscope has no server work: the file opener in app.tsx does
// everything in the browser. bb needs a server entry all the same.
import type { BbPluginApi } from "@get-bb/plugin-sdk";

export default async function plugin(bb: BbPluginApi) {
  bb.log.info("loaded");
}

/** Emplacements de configuration selon le systeme d'exploitation. */

import { homedir } from "node:os";
import path from "node:path";

export const CONFIG_FILE_ENV = "VISION_BRIDGE_CONFIG";
export const CONFIG_FILE_NAME = "vision-bridge.config.env";

export function defaultConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  const override = env[CONFIG_FILE_ENV]?.trim();
  if (override) return path.resolve(expandHome(override));

  if (process.platform === "win32") {
    const appData = env.APPDATA?.trim() || path.join(homedir(), "AppData", "Roaming");
    return path.join(appData, "vision-bridge", CONFIG_FILE_NAME);
  }
  if (process.platform === "darwin") {
    return path.join(homedir(), "Library", "Application Support", "vision-bridge", CONFIG_FILE_NAME);
  }
  const xdg = env.XDG_CONFIG_HOME?.trim() || path.join(homedir(), ".config");
  return path.join(xdg, "vision-bridge", CONFIG_FILE_NAME);
}

export function expandHome(input: string): string {
  if (input === "~") return homedir();
  if (input.startsWith("~/") || input.startsWith("~\\")) {
    return path.join(homedir(), input.slice(2));
  }
  return input;
}

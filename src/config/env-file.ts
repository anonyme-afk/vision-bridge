/**
 * Lecture et ecriture minimale de fichiers d'environnement (KEY=VALUE).
 * Aucune dependance externe : le format est volontairement simple.
 */

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function parseEnvContent(content: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const separator = line.indexOf("=");
    if (separator <= 0) continue;

    let key = line.slice(0, separator).trim();
    if (key.startsWith("export ")) key = key.slice("export ".length).trim();
    if (!KEY_PATTERN.test(key)) continue;

    let value = line.slice(separator + 1).trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.endsWith(quote) && value.length >= 2) {
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      }
    } else {
      const commentAt = value.indexOf(" #");
      if (commentAt >= 0) value = value.slice(0, commentAt).trim();
    }
    values[key] = value;
  }
  return values;
}

export function serializeEnvEntry(key: string, value: string): string {
  if (value === "" || /^[A-Za-z0-9_.:/@+-]+$/.test(value)) return `${key}=${value}`;
  const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
  return `${key}="${escaped}"`;
}

export function serializeEnvFile(values: Record<string, string>, header?: string): string {
  const lines: string[] = [];
  if (header) lines.push(...header.split("\n").map((line) => `# ${line}`), "");
  for (const [key, value] of Object.entries(values)) lines.push(serializeEnvEntry(key, value));
  return `${lines.join("\n")}\n`;
}

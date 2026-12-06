/**
 * Installation de la Skill vision-assistant.
 *
 * Cible par defaut : ~/.claude/skills/vision-assistant
 * Avec --project : ./.claude/skills/vision-assistant
 *
 * Une Skill existante n'est jamais ecrasee sans confirmation ni sauvegarde.
 */

import { cp, mkdir, readdir, rename, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPrompter } from "./ui.js";

/** Racine du projet : dist/cli/.. ou src/cli/.. selon l'execution. */
function packageRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // dist/cli -> dist -> racine ; src/cli -> src -> racine
  return path.resolve(here, "..", "..");
}

export function locateSkillSource(): string {
  return path.join(packageRoot(), "skills", "vision-assistant");
}

export async function runInstallSkill(args: string[]): Promise<number> {
  const project = args.includes("--project");
  const force = args.includes("--force");
  const source = locateSkillSource();

  if (!existsSync(path.join(source, "SKILL.md"))) {
    process.stderr.write(
      `Skill introuvable : ${source}\nExportez le projet complet (npm run build puis npx) ou copiez skills/vision-assistant manuellement.\n`
    );
    return 1;
  }

  const target = project
    ? path.join(process.cwd(), ".claude", "skills", "vision-assistant")
    : path.join(homedir(), ".claude", "skills", "vision-assistant");

  if (existsSync(target)) {
    process.stdout.write(`Une Skill existe deja : ${target}\n`);
    if (!force) {
      const prompter = createPrompter();
      try {
        const ok = await prompter.confirm(
          "Remplacer cette Skill ? L'ancienne version sera sauvegardee a cote.",
          false
        );
        if (!ok) {
          process.stdout.write("Installation annulee. Aucun fichier modifie.\n");
          return 0;
        }
      } finally {
        prompter.close();
      }
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backup = `${target}.bak-${stamp}`;
    await rename(target, backup);
    process.stdout.write(`Sauvegarde de l'ancienne Skill : ${backup}\n`);
  }

  await mkdir(path.dirname(target), { recursive: true });
  await cp(source, target, { recursive: true });

  const files = await readdir(target).catch(() => []);
  await stat(target);

  process.stdout.write(
    [
      `Skill installee : ${target}`,
      `Fichiers : ${files.join(", ") || "SKILL.md"}`,
      "",
      project
        ? "Redemarrez Claude Code dans ce projet : la Skill .claude/skills/ est detectee automatiquement."
        : "Redemarrez Claude Code. Pour ce projet seulement, utilisez --project.",
      ""
    ].join("\n")
  );
  return 0;
}

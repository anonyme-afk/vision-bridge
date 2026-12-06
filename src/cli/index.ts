/** Routage des commandes CLI. */

import { runInstallSkill } from "./install-skill.js";
import { runSetup } from "./setup.js";
import { runStatus } from "./status.js";
import { runTest } from "./test.js";

const HELP = `Vision Bridge 1.0.0

  vision-bridge                 demarre le serveur MCP sur stdio (usage d'un client MCP)
  vision-bridge serve           idem, explicite
  vision-bridge setup           assistant de configuration (URL, cle, modele)
  vision-bridge test            teste la connexion avec une vraie image
  vision-bridge status          affiche la configuration actuelle (sans secret)
  vision-bridge install-skill   installe la Skill vision-assistant pour Claude Code
  vision-bridge help            affiche cette aide

Options :
  setup --non-interactive       ecrit la configuration a partir des variables d'environnement
  install-skill --project       installe dans ./.claude/skills (au lieu de ~/.claude/skills)
  install-skill --force         remplace une Skill existante apres sauvegarde
  --config <chemin>             utilise un fichier de configuration precis
`;

export async function runCli(command: string, rest: string[]): Promise<number> {
  switch (command) {
    case "setup":
      return runSetup(rest);
    case "test":
      return runTest(rest);
    case "status":
      return runStatus(rest);
    case "install-skill":
      return runInstallSkill(rest);
    case "help":
    case "--help":
    case "-h":
      process.stdout.write(HELP);
      return 0;
    default:
      process.stderr.write(`Commande inconnue : ${command}\n\n${HELP}`);
      return 1;
  }
}

/** Extrait la valeur de --config quand elle est fournie. */
export function configPathFromArgs(args: string[]): string | undefined {
  const index = args.indexOf("--config");
  if (index >= 0 && args[index + 1]) return args[index + 1];
  return undefined;
}

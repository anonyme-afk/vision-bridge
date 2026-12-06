/** Aides de saisie interactive (prompt, confirmation, saisie masquee). */

import { Writable } from "node:stream";
import readline from "node:readline/promises";

class MuteStream extends Writable {
  muted = false;

  override _write(chunk: Buffer | string, _encoding: BufferEncoding, callback: (error?: Error | null) => void): void {
    if (!this.muted) process.stdout.write(chunk);
    callback();
  }
}

export interface Prompter {
  ask(question: string, defaultValue?: string): Promise<string>;
  askSecret(question: string): Promise<string>;
  confirm(question: string, defaultValue: boolean): Promise<boolean>;
  close(): void;
}

/** Prompter interactif. Si stdin n'est pas un terminal, lit les lignes du flux. */
export function createPrompter(): Prompter {
  const input = process.stdin;
  const output = new MuteStream();
  const rl = readline.createInterface({ input, output, terminal: process.stdin.isTTY === true });

  return {
    async ask(question, defaultValue) {
      const suffix = defaultValue ? ` [${defaultValue}]` : "";
      const answer = (await rl.question(`${question}${suffix} : `)).trim();
      return answer || defaultValue || "";
    },
    async askSecret(question) {
      // Le libelle est ecrit hors du flux masque : seul l'echo des caracteres
      // saisis est supprime, sinon l'utilisateur ne verrait aucune consigne.
      process.stdout.write(`${question} (saisie masquee) : `);
      output.muted = true;
      try {
        const answer = await rl.question("");
        if (!process.stdout.isTTY) process.stdout.write("\n");
        return answer.trim();
      } finally {
        output.muted = false;
      }
    },
    async confirm(question, defaultValue) {
      const suffix = defaultValue ? " [O/n]" : " [o/N]";
      const answer = (await rl.question(`${question}${suffix} : `)).trim().toLowerCase();
      if (!answer) return defaultValue;
      return ["o", "oui", "y", "yes"].includes(answer);
    },
    close() {
      rl.close();
    }
  };
}

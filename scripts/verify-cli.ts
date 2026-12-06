/**
 * Verification de bout en bout des commandes CLI (setup, status, test,
 * install-skill) contre un faux fournisseur de vision local.
 *
 *   npm run build && npm run verify:cli
 */

import { strict as assert } from "node:assert";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { startFakeVisionServer } from "../tests/helpers/fake-vision-server.js";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "dist", "index.js");
const SECRET = "sk-verify-secret-value-123456";

interface CliRun {
  code: number;
  stdout: string;
  stderr: string;
}

async function cliRun(args: string[], env: Record<string, string> = {}): Promise<CliRun> {
  try {
    const result = await run(process.execPath, [cli, ...args], { env: { ...process.env, ...env } });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failure.code ?? 1, stdout: failure.stdout ?? "", stderr: failure.stderr ?? "" };
  }
}

async function main(): Promise<void> {
  const good = await startFakeVisionServer({ answer: "rouge" });
  const bad = await startFakeVisionServer({ mode: "unauthorized" });
  const work = await mkdtemp(path.join(tmpdir(), "vision-bridge-cli-"));
  const goodConfig = path.join(work, "good.env");
  const badConfig = path.join(work, "bad.env");

  try {
    // 1. setup non interactif
    const setup = await cliRun(["setup", "--non-interactive", "--config", goodConfig], {
      VISION_API_BASE_URL: `${good.baseUrl}/v1/`,
      VISION_API_KEY: SECRET,
      VISION_MODEL: "fake-vision-model"
    });
    assert.equal(setup.code, 0, setup.stderr || setup.stdout);
    const written = await readFile(goodConfig, "utf8");
    assert.ok(written.includes(`VISION_API_KEY="${SECRET}"`) || written.includes(`VISION_API_KEY=${SECRET}`));
    console.error("[cli] setup --non-interactive ok");

    // 2. status, sans secret
    const status = await cliRun(["status", "--config", goodConfig]);
    assert.equal(status.code, 0, status.stderr);
    assert.ok(status.stdout.includes("configure"));
    assert.ok(status.stdout.includes("/v1/chat/completions"), "endpoint normalise attendu");
    assert.ok(!status.stdout.includes("/v1/v1"), "pas de /v1/v1");
    assert.ok(!status.stdout.includes(SECRET), "la cle ne doit pas apparaitre");
    console.error("[cli] status ok, endpoint normalise, cle masquee");

    // 3. test de connexion reussi
    const ok = await cliRun(["test", "--config", goodConfig]);
    assert.equal(ok.code, 0, ok.stdout + ok.stderr);
    assert.ok(ok.stdout.includes("SUCCES"));
    assert.ok(!ok.stdout.includes(SECRET));
    console.error("[cli] test ok (image reelle envoyee)");

    // 4. test de connexion refuse
    await execFile(process.execPath, ["-e", "process.exit(0)"]); // no-op, garde la lisibilite
    await (await import("node:fs/promises")).writeFile(
      badConfig,
      `VISION_API_BASE_URL=${bad.baseUrl}/v1\nVISION_API_KEY=${SECRET}\nVISION_MODEL=fake-vision-model\n`,
      "utf8"
    );
    const refused = await cliRun(["test", "--config", badConfig]);
    assert.equal(refused.code, 1, "un echec doit sortir en code 1");
    assert.ok(refused.stdout.includes("ECHEC"));
    assert.ok(refused.stdout.includes("401"));
    assert.ok(!refused.stdout.includes(SECRET), "la cle ne doit pas fuiter dans l'erreur");
    console.error("[cli] test en echec : code 1, message 401, sans secret");

    // 5. install-skill dans un faux projet
    const target = path.join(work, "projet");
    await (await import("node:fs/promises")).mkdir(target, { recursive: true });
    const install = await new Promise<CliRun>((resolve) => {
      execFile(process.execPath, [cli, "install-skill", "--project"], { cwd: target }, (error, stdout, stderr) => {
        resolve({ code: error ? 1 : 0, stdout: stdout ?? "", stderr: stderr ?? "" });
      });
    });
    assert.equal(install.code, 0, install.stderr);
    const skillFile = path.join(target, ".claude", "skills", "vision-assistant", "SKILL.md");
    const info = await stat(skillFile);
    assert.ok(info.isFile());
    const body = await readFile(skillFile, "utf8");
    assert.ok(body.startsWith("---\nname: vision-assistant\n"), "frontmatter YAML valide attendu");
    console.error("[cli] install-skill --project ok, frontmatter valide");

    console.error("\nVERIFICATION CLI OK : setup, status, test (succes et echec), install-skill. Aucun secret affiche.");
  } finally {
    await good.close();
    await bad.close();
  }
}

main().catch((error: unknown) => {
  console.error(`VERIFICATION CLI ECHEC : ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  process.exitCode = 1;
});

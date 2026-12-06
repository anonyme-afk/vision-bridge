/**
 * Auto-verification de bout en bout : demarre le serveur construit sur stdio,
 * se connecte comme un vrai client MCP, et exerce les six outils contre un faux
 * fournisseur de vision local.
 *
 *   npm run build && npm run smoke
 */

import { strict as assert } from "node:assert";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { TEST_IMAGE_BASE64 } from "../src/images/test-image.js";
import { startFakeVisionServer, textOf } from "../tests/helpers/fake-vision-server.js";

const expectedTools = [
  "analyze_image",
  "compare_images",
  "describe_image",
  "forget_image",
  "get_vision_status",
  "test_vision_connection"
].sort();

async function main(): Promise<void> {
  const vision = await startFakeVisionServer({ answer: "rouge" });
  const root = await mkdtemp(path.join(tmpdir(), "vision-bridge-smoke-"));
  const configPath = path.join(root, "config.env");
  await writeFile(
    configPath,
    [
      `VISION_API_BASE_URL=${vision.baseUrl}/v1`,
      "VISION_API_KEY=smoke-test-key-value",
      "VISION_MODEL=fake-vision-model",
      `VISION_ALLOWED_LOCAL_DIRS=${root}`,
      "VISION_TIMEOUT_MS=5000"
    ].join("\n"),
    "utf8"
  );

  const client = new Client({ name: "vision-bridge-smoke", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["dist/index.js", "serve"],
      env: { ...getDefaultEnvironment(), VISION_BRIDGE_CONFIG: configPath }
    })
  );

  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), expectedTools);
    console.error(`[smoke] ${tools.length} outils listes`);

    const status = await client.callTool({ name: "get_vision_status", arguments: {} });
    assert.ok(!status.isError, textOf(status));
    assert.ok(textOf(status).includes("fake-vision-model"));
    assert.ok(!textOf(status).includes("smoke-test-key-value"), "la cle ne doit pas apparaitre");
    console.error("[smoke] get_vision_status ok, sans secret");

    const connection = await client.callTool({ name: "test_vision_connection", arguments: {} });
    assert.ok(!connection.isError, textOf(connection));
    assert.ok(textOf(connection).includes("SUCCES"));
    console.error("[smoke] test_vision_connection ok (image reelle)");

    const first = await client.callTool({
      name: "analyze_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png", question: "Quelle couleur ?" }
    });
    assert.ok(!first.isError, textOf(first));
    const ref = /image_ref : (vbi_[0-9a-f]{32})/.exec(textOf(first))?.[1];
    assert.ok(ref, "image_ref attendu");
    console.error(`[smoke] analyze_image ok, ref ${ref.slice(0, 12)}...`);

    const followUp = await client.callTool({
      name: "analyze_image",
      arguments: { image_ref: ref, question: "Et la forme ?" }
    });
    assert.ok(!followUp.isError, textOf(followUp));
    console.error("[smoke] question de suivi sur image_ref ok");

    const compare = await client.callTool({
      name: "compare_images",
      arguments: {
        images: [
          { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png" },
          { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png" }
        ],
        question: "Differences ?"
      }
    });
    assert.ok(!compare.isError, textOf(compare));
    console.error("[smoke] compare_images ok");

    const described = await client.callTool({
      name: "describe_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png" }
    });
    assert.ok(!described.isError, textOf(described));
    console.error("[smoke] describe_image ok");

    const forgotten = await client.callTool({ name: "forget_image", arguments: { image_ref: ref } });
    assert.ok(!forgotten.isError, textOf(forgotten));
    console.error("[smoke] forget_image ok");

    const afterForget = await client.callTool({
      name: "analyze_image",
      arguments: { image_ref: ref, question: "Encore ?" }
    });
    assert.equal(afterForget.isError, true, "la reference supprimee doit echouer");
    console.error("[smoke] reference supprimee bien invalidee");

    console.error("\nSMOKE OK : stdio, 6 outils, cache, erreurs explicites, aucun secret affiche.");
  } finally {
    await client.close();
    await vision.close();
  }
}

main().catch((error: unknown) => {
  console.error(`SMOKE ECHEC : ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  process.exitCode = 1;
});

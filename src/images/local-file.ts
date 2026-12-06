/**
 * Lecture d'un fichier image local, limitee aux repertoires autorises.
 *
 * - `realpath` resout les liens symboliques AVANT la verification : un lien qui
 *   pointe hors des repertoires autorises est refuse.
 * - La comparaison se fait sur des chemins normalises avec separateur final,
 *   pour eviter que "/home/user/public" autorise "/home/user/public-secrets".
 */

import { open, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { VisionError } from "../errors.js";

export interface ReadLocalImageOptions {
  allowedDirs: string[];
  maxBytes: number;
}

function isInsideDir(candidate: string, dir: string): boolean {
  const withSeparator = dir.endsWith(path.sep) ? dir : `${dir}${path.sep}`;
  const normalizedCandidate = process.platform === "win32" ? candidate.toLowerCase() : candidate;
  const normalizedDir = process.platform === "win32" ? withSeparator.toLowerCase() : withSeparator;
  return normalizedCandidate === (normalizedDir.endsWith(path.sep) ? normalizedDir.slice(0, -1) : normalizedDir)
    ? true
    : normalizedCandidate.startsWith(normalizedDir);
}

export async function readLocalImage(rawPath: string, options: ReadLocalImageOptions): Promise<{ data: Buffer; realPath: string }> {
  if (options.allowedDirs.length === 0) {
    throw new VisionError(
      "IMAGE_PATH_NOT_ALLOWED",
      "Les chemins locaux sont desactives : VISION_ALLOWED_LOCAL_DIRS n'autorise aucun repertoire.",
      "Ajoutez le dossier de l'image a VISION_ALLOWED_LOCAL_DIRS, ou utilisez une URL."
    );
  }

  if (!path.isAbsolute(rawPath)) {
    throw new VisionError(
      "IMAGE_PATH_NOT_ALLOWED",
      "image_path doit etre un chemin absolu.",
      "Donnez le chemin complet, par exemple C:\\Users\\vous\\Images\\capture.png."
    );
  }

  let resolved: string;
  try {
    resolved = await realpath(rawPath);
  } catch {
    throw new VisionError(
      "IMAGE_UNREACHABLE",
      `Fichier introuvable : ${path.basename(rawPath)}.`,
      "Verifiez le chemin ; l'outil ne peut lire que les fichiers accessibles sur cette machine."
    );
  }

  const allowed = options.allowedDirs.some((dir) => isInsideDir(resolved, dir));
  if (!allowed) {
    throw new VisionError(
      "IMAGE_PATH_NOT_ALLOWED",
      "Ce fichier est hors des repertoires autorises (VISION_ALLOWED_LOCAL_DIRS).",
      `Repertoires autorises : ${options.allowedDirs.join(", ")}.`
    );
  }

  const info = await stat(resolved);
  if (!info.isFile()) {
    throw new VisionError("IMAGE_UNREACHABLE", "Le chemin indique n'est pas un fichier regulier.");
  }
  if (info.size > options.maxBytes) {
    throw new VisionError(
      "IMAGE_TOO_LARGE",
      `Le fichier fait ${Math.round(info.size / 1024)} Ko, au-dela de la limite de ${Math.round(
        options.maxBytes / 1024
      )} Ko.`
    );
  }

  const handle = await open(resolved, "r");
  try {
    const data = await handle.readFile();
    return { data, realPath: resolved };
  } finally {
    await handle.close();
  }
}

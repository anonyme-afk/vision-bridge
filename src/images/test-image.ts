/**
 * Une image PNG 16x16 entierement rouge, integree au projet.
 *
 * Elle sert de preuve minimale que le modele configure traite reellement des
 * pixels : un modele qui refuse les images ne peut pas repondre "rouge".
 * Aucun fichier n'est lu sur le disque et aucun service externe n'est requis.
 */

export const TEST_IMAGE_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAF0lEQVR4nGP4z8BAEiJN9aiGUQ1DSgMAkPn/Afnh+ngAAAAASUVORK5CYII=";

export const TEST_IMAGE_MIME = "image/png";
export const TEST_IMAGE_BYTES = Buffer.from(TEST_IMAGE_BASE64, "base64");

export const TEST_QUESTION =
  "Quelle est la couleur dominante de cette image ? Reponds uniquement par le nom de la couleur, en un seul mot.";

/** Couleurs acceptees comme preuve qu'un modele a bien vu l'image. */
export const EXPECTED_COLOR_KEYWORDS = ["rouge", "red", "rouge vif", "vermillon", "cramoisi", "scarlet"];

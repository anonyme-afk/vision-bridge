/** Retire toute trace de secret d'un texte destine a l'utilisateur ou aux logs. */

const SENSITIVE_QUERY_KEYS =
  /([?&](?:key|api[_-]?key|apikey|token|access[_-]?token|secret|password|sig|signature)=)[^&#\s]*/gi;

export function redactSecret(text: string, secret?: string | null): string {
  let out = text;
  if (secret && secret.length >= 4) {
    out = out.split(secret).join("[REDACTED]");
  }
  return out.replace(SENSITIVE_QUERY_KEYS, "$1[REDACTED]");
}

/**
 * Version affichable d'une URL : origine + chemin, sans identifiants, sans
 * parametres de requete et sans fragment.
 */
export function sanitizeUrlForDisplay(raw: string): string {
  try {
    const url = new URL(raw);
    const credentials = url.username || url.password ? "[identifiants-masques]@" : "";
    return `${url.protocol}//${credentials}${url.host}${url.pathname}`;
  } catch {
    return raw.replace(/[?#].*$/, "");
  }
}

/** Nettoie un message fournisseur : secret retire, espaces normalises, longueur bornee. */
export function sanitizeProviderMessage(message: string, secret?: string | null, maxLength = 600): string {
  const cleaned = redactSecret(message, secret)
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}…` : cleaned;
}

# Installer Vision Bridge avec un agent

**Nom du projet et du depot : `vision-bridge`**
https://github.com/anonyme-afk/vision-bridge

Ce fichier sert a une seule chose : donner une URL a un agent (Claude Code, Codex,
Cursor, ou un agent maison) et le laisser installer, configurer et lancer le
serveur, en te guidant pour la cle API.

---

## Version courte (a copier telle quelle)

Une seule chose a retenir : ce n'est pas un prompt pour *analyser des images*,
c'est un prompt pour *installer et configurer* le serveur. L'agent clone, compile,
lance la configuration, teste, branche le serveur MCP et t'explique quoi faire.

```text
Configure Vision Bridge pour moi depuis https://github.com/anonyme-afk/vision-bridge

Tu es mon guide, pas un executeur muet : UNE etape a la fois, et tu attends ma reponse.

1. Verifie node --version (il faut 22 ou plus). Si absent, dis-le et arrete-toi.
2. Clone le depot dans un dossier de mon choix, puis npm install et npm run build.
3. Lance "node dist/index.js setup" DANS UN TERMINAL VISIBLE et demande-moi d'y repondre :
   URL de base de mon API, cle API (saisie masquee), nom exact du modele,
   format openai-compatible, chemin /chat/completions.
   Ne me demande JAMAIS la cle dans le chat et ne l'affiche jamais.
4. Lance "node dist/index.js test". Attendu : SUCCES et la couleur rouge.
   Si la couleur n'est pas rouge, dis-le-moi clairement : c'est le modele a changer.
5. Enregistre le serveur MCP, puis verifie qu'il est Connected :
   claude mcp add vision-bridge --transport stdio -- node <chemin>/dist/index.js serve
   claude mcp get vision-bridge
   Autre client (Codex, Cursor, agent maison) : memes commande et arguments,
   dans SON format de configuration MCP. Le serveur MCP est standard, la Skill est
   specifique a Claude Code.
6. Installe la Skill : "node dist/index.js install-skill" (ou --project).
   Demande-moi avant de remplacer une Skill existante.
7. Demande-moi mon dossier d'images, puis ajoute-le a VISION_ALLOWED_LOCAL_DIRS
   dans le fichier de configuration, sans toucher aux autres lignes.
8. Termine par : la liste des 6 outils, deux exemples de demandes que je peux
   maintenant faire, et la phrase "redemarre Claude Code".
```

---

## Le bloc a copier dans ton agent (version detaillee)

Copie tout ce qui est entre les lignes, remplace rien, envoie-le tel quel.

```text
Installe et configure Vision Bridge sur ma machine, en me guidant a chaque etape.

DEPOT : https://github.com/anonyme-afk/vision-bridge
Nom du paquet : vision-bridge

REGLE ABSOLUE
Ne me demande JAMAIS ma cle API dans la conversation, et ne l'affiche jamais,
meme partiellement. La cle se saisit uniquement dans le terminal, via la
commande setup. Si tu as besoin de la verifier, utilise "status" : il renvoie
une version masquee.

ETAPE 1 - Verifier l'environnement
  node --version        (il faut 22 ou plus)
  npm --version
  git --version
Si Node manque, dis-le-moi avant de continuer.

ETAPE 2 - Recuperer le projet
Choisis un dossier, par exemple :
  C:\Users\<mon_nom>\vision-bridge   (Windows)
  ~/vision-bridge                   (macOS / Linux)
Puis :
  git clone https://github.com/anonyme-afk/vision-bridge.git
  cd vision-bridge
  npm install
  npm run build
Si npm install echoue, montre-moi l'erreur exacte au lieu de continuer.

ETAPE 3 - Configurer l'API de vision
Lance dans un terminal interactif (pas dans le chat) :
  node dist\index.js setup        (Windows)
  node dist/index.js setup        (macOS / Linux)
Puis dis-moi de repondre aux questions, et rappelle-moi ce qu'on attend :
  1. URL de base : l'adresse de mon API, terminee le plus souvent par /v1
  2. Cle API : saisie masquee, je la tape moi-meme
  3. Modele : le nom exact du modele qui accepte les images
  4. Format : openai-compatible
  5. Chemin : /chat/completions
Le fichier est ecrit hors du projet :
  Windows : %APPDATA%\vision-bridge\vision-bridge.config.env
  macOS   : ~/Library/Application Support/vision-bridge/vision-bridge.config.env
  Linux   : ~/.config/vision-bridge/vision-bridge.config.env

ETAPE 4 - Verifier avec une vraie image
  npm run test-connection
Attendu : "Etat : SUCCES" et une reponse citant la couleur rouge.
Si la reponse ne cite pas le rouge, le modele ne voit pas les images :
dis-le-moi clairement, ne considere pas l'installation comme reussie.

ETAPE 5 - Enregistrer le serveur MCP
Claude Code :
  claude mcp add vision-bridge --transport stdio -- node <chemin_absolu>/dist/index.js serve
  claude mcp get vision-bridge      (doit afficher Connected)
Autre client (Codex, Cursor, agent maison) : ajoute l'entree equivalente dans
SON fichier de configuration MCP, au format de ce client, avec :
  command = node
  args    = ["<chemin_absolu>/dist/index.js", "serve"]

ETAPE 6 - Installer la Skill (Claude Code uniquement)
  node dist\index.js install-skill            (global, ~/.claude/skills)
  node dist\index.js install-skill --project  (limite au projet courant)
Si une Skill existe deja, demande-moi avant de la remplacer.

ETAPE 7 - Autoriser mon dossier d'images
Demande-moi le dossier ou se trouvent mes images, puis ajoute cette ligne dans
le fichier de configuration :
  VISION_ALLOWED_LOCAL_DIRS=<mon_dossier>
(separateur ; sous Windows, : sous macOS et Linux). Sans cette ligne, seules
les URL et le Base64 fonctionnent.

ETAPE 8 - Terminer
Donne-moi :
  - la liste des 6 outils visibles,
  - le chemin du fichier de configuration utilise,
  - la phrase "redemarre Claude Code" (ou ton client),
  - et deux exemples de demandes que je peux maintenant faire.
```

---

## Les deux commandes de test

| Commande | Ce qu'elle prouve | Cout |
| --- | --- | --- |
| `npm run test-connection` | ton URL, ta cle et ton modele traitent vraiment une image | un appel facture par ton fournisseur |
| `npm test` | 120 tests du code, sur un faux serveur local | gratuit, aucune cle |

`npm run test-connection` repond **SUCCES** et une couleur **rouge** : la chaine
complete fonctionne. Autre chose : c'est le modele qu'il faut changer, pas la
configuration.

---

## Ce que l'agent ne peut pas faire a ta place

- **Saisir la cle.** Elle se tape dans le terminal, ou s'ecrit dans le fichier
  de configuration. Jamais dans le chat.
- **Deviner ton URL ou ton modele.** Ce sont trois valeurs de ton compte chez ton
  fournisseur : URL de base, cle, nom exact du modele.
- **Lire une image que ton client n'expose pas.** Sans chemin, URL ou donnees,
  l'analyse est impossible : il faut fournir une source.

---

## Autre agent que Claude Code

Le serveur MCP est standard : tout client MCP sait l'utiliser. Ce qui change :

- **le fichier de configuration MCP** : chaque client a le sien, au format de ce
  client (`mcpServers`, `servers`, ou une interface graphique) ;
- **la Skill** : `SKILL.md` est un format Claude Code. Un autre agent ne le lit
  pas tout seul : donne-lui le fichier comme contexte, ou recopie ses regles
  dans ses propres instructions.

Les deux commandes qui marchent partout :

```powershell
node dist\index.js status
```

```powershell
node dist\index.js test
```

Elles ne dependent ni du client ni de la Skill.

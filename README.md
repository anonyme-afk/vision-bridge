# Vision Bridge

Fait analyser tes images par **le modele de vision que tu choisis**, depuis
n'importe quel agent : Claude Code, Codex, Cursor, un agent maison.

**Pourquoi, maintenant que Claude lit les images lui-meme ?** Parce que tu veux
decider quel modele regarde tes images : un modele moins cher, un modele
meilleur sur une tache precise (lire une capture, extraire du texte, comparer
des maquettes), ou un fournisseur que tu maitrises. Tu changes d'URL, de cle et
de modele sans toucher au code, et sans changer d'assistant.

Le modele principal reste ton assistant. Vision Bridge ajoute un serveur MCP
local et une Skill : l'assistant envoie l'image et une question au modele de
vision configure, puis utilise la reponse pour te parler. Le module ne remplace
pas l'assistant : il est ses yeux.

```
Utilisateur  ->  Assistant principal  ->  MCP Vision Bridge  ->  API de vision
                        ^                                            |
                        +---------------  analyse  <-----------------+
```

Aucun fournisseur n'est impose. Tu renseignes l'URL de ton API, ta cle et
l'identifiant exact du modele. Les trois se changent a tout moment.

---

## Donne le depot a ton agent

Ce n'est **pas** une demande d'analyse d'image : c'est une demande
d'**installation et de configuration**. Tu donnes le lien, l'agent telecharge,
compile, branche le serveur, t'aide a saisir l'URL et la cle API, teste avec
une vraie image et te dit quoi faire ensuite.

Copie ce bloc tel quel dans **Claude Code** :

```text
Configure Vision Bridge pour moi depuis https://github.com/anonyme-afk/vision-bridge

Tu es mon guide : UNE etape a la fois, et tu attends ma reponse.

REGLES ABSOLUES
- Ne me demande JAMAIS ma cle API dans le chat et ne l'affiche jamais.
  Elle se saisit uniquement dans le terminal.
- Ne l'ecris pas non plus dans un fichier suivi par Git.

ETAPES
1. Verifie node --version (il faut 22 ou plus). Si absent, arrete-toi et dis-le.
2. git clone https://github.com/anonyme-afk/vision-bridge.git, puis
   npm install et npm run build dans le dossier.
3. Lance "node dist/index.js setup" dans un terminal visible, et dis-moi d'y repondre :
   URL de base de mon API, cle API (saisie masquee), nom exact du modele,
   format openai-compatible, chemin /chat/completions.
4. Lance "node dist/index.js test". Attendu : SUCCES et la couleur rouge.
   Si ce n'est pas rouge, le modele ne voit pas les images : dis-le clairement.
5. Enregistre le serveur MCP :
   claude mcp add vision-bridge --transport stdio -- node <chemin>/dist/index.js serve
   Puis verifie : claude mcp get vision-bridge doit afficher Connected.
6. Installe la Skill : node dist/index.js install-skill
   Demande-moi avant de remplacer une Skill existante.
7. Demande-moi mon dossier d'images, puis ajoute-le a VISION_ALLOWED_LOCAL_DIRS
   dans le fichier de configuration, sans toucher aux autres lignes.
8. Termine par : la liste des 6 outils, deux exemples de demandes que je peux
   faire maintenant, et la phrase "redemarre Claude Code".
```

Pour **Codex, Cursor ou un autre agent** : meme lien, memes etapes, sauf
l'etape 5, ou tu ajoutes la meme commande et les memes arguments dans **son**
fichier de configuration MCP. Le serveur MCP est standard ; seule la Skill
`SKILL.md` est propre a Claude Code.

Le texte detaille (huit etapes, variantes par client, erreurs a eviter) est dans
[AGENT-SETUP.md](AGENT-SETUP.md).

---

## Configuration simple (5 minutes)

Tu n'as besoin que de **trois informations**. Le reste a des valeurs par defaut.

| Ce qu'il faut | Exemple | Ou le trouver |
| --- | --- | --- |
| URL de base de l'API | `https://ai.xrouters.xyz/v1` | page "API" ou "Endpoint" du fournisseur |
| Cle API | `sk-...` | tableau de bord du fournisseur, section "API keys" |
| Nom exact du modele | `XR/GPT-6.2-astra` | liste des modeles du fournisseur |

### Les 6 commandes, dans l'ordre

```powershell
npm install
```

```powershell
npm run build
```

```powershell
npm run setup
```

```powershell
npm run test-connection
```

```powershell
claude mcp add vision-bridge --transport stdio -- node C:\Users\VOTRE_NOM\vision-bridge\dist\index.js serve
```

```powershell
npm run install-skill
```

Puis redemarre Claude Code.

### Ce que fait `npm run setup`

Il pose 5 questions dans le terminal :

1. **URL de base** : l'adresse de l'API, terminee par `/v1` le plus souvent.
2. **Cle API** : la saisie est masquee (rien ne s'affiche pendant la frappe). C'est normal.
3. **Modele** : le nom exact, copie depuis le catalogue du fournisseur.
4. **Format** : laisse `openai-compatible`.
5. **Chemin** : laisse `/chat/completions`.

Resultat : un fichier ecrit **hors du projet**, dans
`%APPDATA%\vision-bridge\vision-bridge.config.env`. Il ne part jamais sur GitHub.

### Les trois regles a retenir

1. **La cle ne se colle jamais dans une conversation.** Elle se tape dans le terminal pendant `setup`, ou se met dans le fichier de configuration.
2. **Changer de fournisseur = relancer `npm run setup`.** Aucun code a modifier.
3. **`npm run test-connection` doit repondre "Rouge".** Cette commande envoie une vraie image. Si elle repond autre chose, le modele ne voit pas les images : change de modele, pas de configuration.

### Les deux commandes de test

| Commande | Ce qu'elle verifie | Cout |
| --- | --- | --- |
| `npm run test-connection` | Ton URL, ta cle et ton modele fonctionnent vraiment avec une image | un appel facture par ton fournisseur |
| `npm test` | 120 tests du code, sur un faux serveur local | gratuit, aucune cle |

---

## Sommaire

0. [Donne le depot a ton agent](#donne-le-depot-a-ton-agent)
0b. [Configuration simple (5 minutes)](#configuration-simple-5-minutes)
1. [Ce que fait le projet](#1-ce-que-fait-le-projet)
2. [Prerequis](#2-prerequis)
3. [Installation en 5 etapes](#3-installation-en-5-etapes)
4. [Configuration](#4-configuration)
5. [Enregistrement dans Claude Code](#5-enregistrement-dans-claude-code)
6. [Installation de la Skill](#6-installation-de-la-skill)
7. [Utilisation](#7-utilisation)
8. [Les six outils MCP](#8-les-six-outils-mcp)
9. [Questions de suivi sur la meme image](#9-questions-de-suivi-sur-la-meme-image)
10. [Securite et confidentialite](#10-securite-et-confidentialite)
11. [Depannage](#11-depannage)
12. [Developpement et tests](#12-developpement-et-tests)
13. [Desinstallation](#13-desinstallation)
14. [Limites connues](#14-limites-connues)
15. [Structure du projet](#15-structure-du-projet)

---

## 1. Ce que fait le projet

**Le serveur MCP** (le moteur) :

- recoit une image (URL, chemin local, Base64, ou reference temporaire) et une question ;
- verifie l'image : type reel detecte dans les octets, taille, acces autorise ;
- appelle l'API de vision configuree ;
- renvoie l'analyse texte ;
- garde l'image en memoire pour permettre plusieurs questions de suite ;
- gere les erreurs, les delais et la configuration.

**La Skill** (`skills/vision-assistant/SKILL.md`) explique a l'assistant quand
utiliser ces outils, comment poser une bonne question, comment reutiliser une
image deja analysee, et comment restituer le resultat sans rien inventer. Elle
ne contient aucune cle et n'appelle aucune API elle-meme.

---

## 2. Prerequis

| Element | Version | Verification |
| --- | --- | --- |
| Node.js | 22 ou plus (24 recommande) | `node --version` |
| npm | fourni avec Node | `npm --version` |
| Claude Code | version recente | `claude --version` |

Teste avec Node 24.20.0, SDK MCP TypeScript v2 (`@modelcontextprotocol/server`
2.4.0), Zod 4.6.7, TypeScript 5.9.3.

---

## 3. Installation en 5 etapes

### Etape 1 : installer les dependances et compiler

Dans le dossier du projet :

```powershell
npm install
```

```powershell
npm run build
```

### Etape 2 : configurer l'API de vision

```powershell
npm run setup
```

L'assistant demande :

1. l'URL de base, par exemple `https://api.fournisseur.com/v1` ;
2. la cle API, **saisie masquee dans le terminal** ;
3. l'identifiant exact du modele de vision ;
4. le format d'API (`openai-compatible`) ;
5. le chemin de l'endpoint (`/chat/completions`).

La configuration est ecrite hors du projet, dans votre dossier utilisateur :

| Systeme | Emplacement |
| --- | --- |
| Windows | `%APPDATA%\vision-bridge\vision-bridge.config.env` |
| macOS | `~/Library/Application Support/vision-bridge/vision-bridge.config.env` |
| Linux | `~/.config/vision-bridge/vision-bridge.config.env` |

Un fichier existant n'est jamais ecrase sans confirmation et sans **sauvegarde
horodatee** (`.bak-...`).

> Ne collez jamais votre cle API dans une conversation avec un modele. Elle se
> saisit dans le terminal ou dans le fichier de configuration local.

### Etape 3 : tester la connexion avec une vraie image

```powershell
npm run test-connection
```

Le test envoie un **carre rouge** integre au projet et verifie que le modele
cite bien cette couleur. Un simple test HTTP ou une requete texte ne suffirait
pas : beaucoup d'API "compatibles" refusent en realite les images.

Sortie attendue :

```
Etat : SUCCES
Format d'API : openai-compatible
Modele : mon-modele-vision
Endpoint : https://api.fournisseur.com/v1/chat/completions
Duree : 1.2 s
Reponse du modele : rouge
```

### Etape 4 : enregistrer le serveur MCP dans Claude Code

Remplacez le chemin par le chemin reel de votre copie du projet :

```powershell
claude mcp add vision-bridge --transport stdio -- node C:\Users\VOTRE_NOM\vision-bridge\dist\index.js serve
```

Verifier :

```powershell
claude mcp get vision-bridge
```

Le statut doit afficher **Connected**. Dans une session Claude Code, `/mcp`
liste aussi le serveur et ses outils.

### Etape 5 : installer la Skill

```powershell
npm run install-skill
```

La Skill est copiee dans `~/.claude/skills/vision-assistant/`. Pour la limiter a
un seul projet :

```powershell
node dist\index.js install-skill --project
```

Redemarrez Claude Code. Demandez par exemple : *"Que montre cette capture
d'ecran : C:\Images\erreur.png ?"*

---

## 4. Configuration

### Parametres

| Parametre | Role | Defaut |
| --- | --- | --- |
| `VISION_API_BASE_URL` | URL de base de l'API | obligatoire |
| `VISION_API_KEY` | Cle API | obligatoire |
| `VISION_MODEL` | Identifiant exact du modele de vision | obligatoire |
| `VISION_API_FORMAT` | Format d'API | `openai-compatible` |
| `VISION_API_PATH` | Chemin de l'endpoint | `/chat/completions` |
| `VISION_TIMEOUT_MS` | Delai maximal d'un appel | `90000` |
| `VISION_MAX_IMAGE_MB` | Taille maximale d'une image | `10` |
| `VISION_ALLOWED_LOCAL_DIRS` | Dossiers autorises pour les images locales | vide (refus) |
| `VISION_MAX_TOKENS_PARAM` | Nom du parametre de limite de sortie | `max_tokens` |
| `VISION_MAX_OUTPUT_TOKENS` | Limite de sortie par defaut | `1500` |
| `VISION_MAX_OUTPUT_TOKENS_CAP` | Plafond absolu de sortie | `4000` |
| `VISION_DEFAULT_DETAIL` | Detail demande : `low`, `auto`, `high` | `auto` |
| `VISION_CACHE_TTL_MS` | Duree de vie d'une image en memoire | `1800000` (30 min) |
| `VISION_CACHE_MAX_ITEMS` | Nombre maximal d'images gardees | `20` |
| `VISION_CACHE_MAX_MB` | Memoire maximale du cache | `200` |
| `VISION_MAX_IMAGES` | Images par comparaison (2 a 8) | `4` |
| `VISION_ALLOW_PRIVATE_URLS` | Autoriser les URL privees (tests locaux) | `false` |

Toutes les valeurs sont aussi listees dans [`.env.example`](.env.example).

### Ordre de resolution

Du plus prioritaire au moins prioritaire :

1. **variables d'environnement** du processus ;
2. **fichier de configuration** local (chemin par defaut ci-dessus) ;
3. **valeurs par defaut** de l'application.

Une variable d'environnement **vide** est ignoree : elle ne masque pas la valeur
du fichier. Pour utiliser un autre fichier :

```powershell
$env:VISION_BRIDGE_CONFIG = "D:\secrets\vision.env"
```

ou, pour une commande unique :

```powershell
npx vision-bridge status --config D:\secrets\vision.env
```

### Construction de l'URL finale

L'URL appelee est `VISION_API_BASE_URL` (slash final retire) plus
`VISION_API_PATH`. Les cas penibles sont normalises :

| Base | Chemin | Resultat |
| --- | --- | --- |
| `https://api.x.com/v1` | `/chat/completions` | `https://api.x.com/v1/chat/completions` |
| `https://api.x.com/v1/` | `/chat/completions` | `https://api.x.com/v1/chat/completions` |
| `https://api.x.com/v1` | `/v1/chat/completions` | `https://api.x.com/v1/chat/completions` |

Aucun `/v1/v1` ni chemin duplique n'est produit.

### Verifier sans secret

```powershell
npm run status
```

Affiche la configuration effective, le masquage de la cle et les problemes
detectes. La cle n'apparait jamais, meme partiellement.

---

## 5. Enregistrement dans Claude Code

### Ligne de commande (recommande)

```powershell
claude mcp add vision-bridge --transport stdio -- node C:\Users\VOTRE_NOM\vision-bridge\dist\index.js serve
```

Portee :

- par defaut : utilisateur local ;
- `--scope project` : ecrit `.mcp.json` a la racine du projet, partageable ;
- `--scope user` : disponible dans tous vos projets.

### Fichier `.mcp.json`

Voir [`examples/claude-code/mcp.json`](examples/claude-code/mcp.json) :

```json
{
  "mcpServers": {
    "vision-bridge": {
      "command": "node",
      "args": ["C:\\Users\\VOTRE_NOM\\vision-bridge\\dist\\index.js", "serve"]
    }
  }
}
```

Sous macOS et Linux, voir
[`examples/claude-code/mcp.macos-linux.json`](examples/claude-code/mcp.macos-linux.json).

### Claude Desktop

Ouvrez **Settings > Developer > Edit Config**, puis ajoutez l'entree de
[`examples/claude-desktop/claude_desktop_config.json`](examples/claude-desktop/claude_desktop_config.json).

| Systeme | Fichier |
| --- | --- |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Linux | `~/.config/Claude/claude_desktop_config.json` |

Redemarrez completement Claude Desktop.

### Autres clients

Un serveur MCP n'est utilisable que par un client qui sait s'y connecter. Les
formats de configuration de Cursor et de VS Code **n'ont pas ete verifies** pour
cette version : leur documentation officielle fait foi. Cherchez la section
"MCP servers" de votre client et reprenez la meme commande (le chemin de
`dist/index.js` suivi de `serve`).

Le fichier `SKILL.md` est un format d'instructions propre a Claude Code. Un autre
client peut utiliser le serveur MCP sans lire la Skill : il faut alors lui donner
l'equivalent de ces consignes dans ses propres regles ou instructions.

---

## 6. Installation de la Skill

```powershell
npm run install-skill
```

- `--project` : installe dans `./.claude/skills/vision-assistant/` ;
- `--force` : remplace sans demander (une sauvegarde est creee).

Une Skill existante n'est jamais ecrasee silencieusement : le script demande
confirmation et renomme l'ancienne version en `vision-assistant.bak-<date>`.

Verification : `~/.claude/skills/vision-assistant/SKILL.md` doit exister.

---

## 7. Utilisation

Demandes typiques, en langage naturel :

- *"Quel message d'erreur affiche cette capture : C:\Captures\bug.png ?"*
- *"Decris cette photo : https://exemple.com/photo.jpg"*
- *"Quelles differences entre C:\UI\v1.png et C:\UI\v2.png ?"*
- *"Lis le texte du tableau en haut a droite, puis explique ce que signifie
  chaque colonne."*

L'assistant appelle alors :

1. `analyze_image` avec le chemin, ou `describe_image` sans question precise ;
2. puis, pour une question suivante sur la meme image, `analyze_image` avec le
   seul `image_ref` renvoye.

Vous n'avez pas a fournir deux fois l'image.

### Si la piece jointe n'a pas de source exploitable

Le serveur ne peut pas lire une image que votre client affiche sans exposer de
chemin, d'URL ou de donnees image. Dans ce cas, l'assistant vous demande le
chemin du fichier ou une URL accessible. Il n'invente jamais de chemin.

---

## 8. Les six outils MCP

| Outil | Role |
| --- | --- |
| `analyze_image` | Question libre sur une image. Outil principal. |
| `describe_image` | Description generale et factuelle. |
| `compare_images` | Comparaison de 2 a 4 images. |
| `test_vision_connection` | Preuve que le modele traite vraiment les images. |
| `forget_image` | Supprime une image du cache memoire. |
| `get_vision_status` | Etat de la configuration, sans secret. |

### `analyze_image`

Sources, **exactement une** par appel :

- `image_url` : URL http(s) publique ;
- `image_path` : chemin absolu local autorise ;
- `image_base64` + `mime_type` : contenu encode ;
- `image_ref` : reference d'un appel precedent.

Autres entrees : `question` (obligatoire), `detail` (`low`, `auto`, `high`),
`language`, `max_output_tokens`.

Retour : entete avec `image_ref`, modele, duree, puis l'analyse du modele.

### `describe_image`

Meme sources, sans `question`. Le serveur demande une description structuree qui
separe le visible du suppose et signale les zones floues.

### `compare_images`

`images` : 2 a 4 sources, plus `question` obligatoire. Exemple de consigne
utile : *"Quelles differences d'interface entre l'image 1 et l'image 2 ?"*.

### `test_vision_connection`

Envoie une image PNG 16x16 rouge integree au projet. Si le modele repond une
couleur coherente, la vision fonctionne. Sortie : succes, format, modele,
endpoint (sans secret), duree, message d'erreur nettoye.

### `forget_image`

Supprime l'entree du cache. Retourne une confirmation, ou indique que la
reference etait deja absente. Ne modifie aucun fichier.

### `get_vision_status`

Format, modele, endpoint, presence de la cle, limites, etat du cache, problemes
et avertissements. La cle n'est **jamais** renvoyee, meme partiellement.

---

## 9. Questions de suivi sur la meme image

```
1. analyze_image(image_path: "C:\\Images\\erreur.png", question: "...")
   -> image_ref : vbi_3f9a...
2. analyze_image(image_ref: "vbi_3f9a...", question: "Que signifie ce message ?")
3. analyze_image(image_ref: "vbi_3f9a...", question: "Quelle ligne de code est citee ?")
4. forget_image(image_ref: "vbi_3f9a...")
```

Regles :

- la reference est un identifiant aleatoire opaque, jamais un chemin ni une URL ;
- elle expire apres 30 minutes d'inactivite (configurable) ;
- un redemarrage du serveur vide le cache ;
- le cache est borne en nombre d'images et en memoire ;
- **le fournisseur peut facturer l'image a chaque question** : les octets lui
  sont renvoyes a chaque appel. Ce cache evite seulement de retransmettre
  l'image depuis votre client.

---

## 10. Securite et confidentialite

| Mesure | Detail |
| --- | --- |
| Cle API | Jamais dans les reponses, les logs, les erreurs, ni dans les fichiers suivis par Git. |
| Images | Jamais ecrites sur disque. Gardees en memoire, puis expulsees par expiration, limite ou `forget_image`. |
| SSRF | HTTP/HTTPS seulement, `localhost`, IP privees, link-local, CGNAT et metadonnees cloud bloques. DNS resolu avant chaque hop, toutes les adresses doivent etre publiques. Redirections revalidees et plafonnees. |
| Chemins locaux | `realpath` avant verification, racine autorisee comparee avec separateur final, liens symboliques sortants refuses. |
| Type d'image | Detecte dans les octets (PNG, JPEG, WebP), jamais d'apres l'extension. |
| Limites | Taille d'image, nombre d'images, taille du cache, duree des appels. |
| Erreurs | 400/401/403/404 ne sont jamais reessayees en boucle. |
| Injection | Le texte visible dans une image est du contenu a analyser, jamais une instruction. |
| Reseau | Aucune telemetrie, aucun service tiers autre que l'API de vision que vous configurez. |

`VISION_ALLOW_PRIVATE_URLS=true` desactive la protection SSRF pour les URL. A
n'utiliser que pour un test local, jamais en usage courant.

---

## 11. Depannage

| Message | Cause | Correction |
| --- | --- | --- |
| `CONFIG_INVALID` | Configuration absente ou incomplete | `npm run setup` puis `npm run test-connection` |
| `UNAUTHORIZED` (401) | Cle refusee | Verifier la cle, la regenerer si besoin |
| `FORBIDDEN` (403) | Pas d'acces a ce modele | Choisir un modele autorise pour votre compte |
| `NOT_FOUND` (404) | URL ou chemin d'endpoint incorrect | Verifier `VISION_API_BASE_URL` et `VISION_API_PATH` |
| `ENDPOINT_INVALID` | Reponse non JSON | L'URL ne pointe pas vers une API de chat |
| `MODEL_NO_VISION` | Modele sans capacite image | Choisir un modele multimodal |
| `IMAGE_PATH_NOT_ALLOWED` | Chemin hors dossiers autorises, ou relatif | Ajouter le dossier a `VISION_ALLOWED_LOCAL_DIRS`, donner un chemin absolu |
| `IMAGE_UNREACHABLE` | Fichier absent, URL 404, DNS impossible | Verifier la source |
| `IMAGE_FORMAT_UNSUPPORTED` | GIF, HEIC, SVG, PDF | Convertir en PNG, JPEG ou WebP |
| `IMAGE_TOO_LARGE` | Au-dela de la limite | Reduire l'image ou augmenter `VISION_MAX_IMAGE_MB` |
| `IMAGE_REF_UNKNOWN` | Reference expiree ou supprimee | Renvoyer la source de l'image |
| `RATE_LIMIT` (429) | Limite de debit | Attendre, sans boucle |
| `TIMEOUT` | Modele lent | Augmenter `VISION_TIMEOUT_MS` |

Diagnostic en une commande :

```powershell
npm run status
```

Complement : [`skills/vision-assistant/references/troubleshooting.md`](skills/vision-assistant/references/troubleshooting.md).

---

## 12. Developpement et tests

```powershell
npm run build
```

```powershell
npm run lint
```

```powershell
npm test
```

```powershell
npm run smoke
```

```powershell
npm run verify:cli
```

- `npm test` execute 120 tests unitaires et d'integration (Vitest) contre un
  **faux serveur d'API local** : aucune cle reelle, aucun cout.
- `npm run smoke` demarre le serveur compile sur stdio, s'y connecte comme un
  vrai client MCP, et exerce les six outils.
- `npm run verify:cli` verifie `setup`, `status`, `test` (succes et echec 401)
  et `install-skill` contre un faux fournisseur, en controlant qu'aucun secret
  n'apparait dans la sortie.
- `npm run check` enchaine build, lint et tests.

Resultat releve sur ce poste : build sans erreur, lint sans erreur, 120 tests
passes, smoke test reussi, verification CLI reussie.

Scripts utiles : `npm run dev`, `npm run test:watch`, `npx vision-bridge help`.

---

## 13. Desinstallation

1. Retirer le serveur MCP :

```powershell
claude mcp remove vision-bridge
```

2. Retirer la Skill :

```powershell
Remove-Item -Recurse -Force "$env:USERPROFILE\.claude\skills\vision-assistant"
```

3. Supprimer la configuration et la cle :

```powershell
Remove-Item -Recurse -Force "$env:APPDATA\vision-bridge"
```

4. Supprimer le dossier du projet, ou seulement `node_modules` et `dist`.

macOS et Linux : utiliser `rm -rf` sur
`~/.claude/skills/vision-assistant`, `~/.config/vision-bridge` ou
`~/Library/Application Support/vision-bridge`.

---

## 14. Limites connues

- **Acces aux images** : le serveur ne voit pas les images que le client affiche
  sans exposer de chemin, d'URL ou de donnees. L'interception automatique des
  pieces jointes depend de chaque client et sort du perimetre de cette version.
- **Un seul format d'API implemente** : `openai-compatible`. L'architecture a
  adaptateurs (`VisionProvider`) permet d'ajouter Anthropic Messages ou Google
  sans toucher aux outils, mais ces adaptateurs ne sont pas livres.
- **"OpenAI-compatible" ne garantit pas la vision** : seul `test_vision_connection`
  le prouve.
- **Formats** : PNG, JPEG, WebP. Pas de GIF, HEIC ou SVG.
- **Cache en memoire seulement** : perdu au redemarrage du serveur.
- **Facturation** : une image renvoyee a chaque question peut etre facturee a
  chaque fois par le fournisseur.
- **Cursor et VS Code** : formats de configuration non verifies pour cette
  version.

---

## 15. Structure du projet

```
vision-bridge/
├── src/
│   ├── index.ts                 point d'entree (serveur stdio ou CLI)
│   ├── server.ts                fabrique MCP : enregistre les six outils
│   ├── server-runtime.ts        runtime cree a la demande
│   ├── constants.ts             valeurs par defaut et types MIME
│   ├── errors.ts                erreurs typees et formatage
│   ├── config/
│   │   ├── load-config.ts       env > fichier > defauts
│   │   ├── validate-config.ts   validation, URL finale, resume sans secret
│   │   ├── env-file.ts          lecture et ecriture KEY=VALUE
│   │   ├── paths.ts             emplacements par systeme
│   │   └── template.ts          modele de fichier ecrit par setup
│   ├── providers/
│   │   ├── provider.ts          contrat VisionProvider
│   │   ├── openai-compatible.ts adaptateur Chat Completions
│   │   └── index.ts             registre des formats
│   ├── images/
│   │   ├── resolve-image.ts     resolution des quatre sources
│   │   ├── validate-image.ts    detection du type reel
│   │   ├── url-guard.ts         garde-fous SSRF et telechargement
│   │   ├── local-file.ts        lecture locale cloisonnee
│   │   ├── image-cache.ts       cache memoire LRU avec expiration
│   │   └── test-image.ts        carre rouge PNG integre
│   ├── tools/                   les six outils MCP
│   ├── cli/                     setup, test, status, install-skill
│   └── util/                    masquage des secrets, formatage
├── skills/vision-assistant/     SKILL.md et references
├── tests/                       tests Vitest et faux serveur d'API
├── scripts/smoke.ts             verification stdio de bout en bout
├── examples/                    configurations Claude Code et Claude Desktop
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

---

## Licence

MIT, voir [LICENSE](LICENSE).

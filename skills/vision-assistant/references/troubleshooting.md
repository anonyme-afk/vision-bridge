# Depannage Vision Bridge

## Erreurs de configuration

| Code | Signification | Correction |
| --- | --- | --- |
| `CONFIG_MISSING` | Aucune valeur trouvee | `npx vision-bridge setup` |
| `CONFIG_INVALID` | Valeur presente mais invalide | Lire la liste des problemes renvoyee |

Verifier l'etat sans secret : `npx vision-bridge status` ou l'outil
`get_vision_status`.

## Erreurs d'authentification et d'endpoint

| Code | Cause probable |
| --- | --- |
| `UNAUTHORIZED` (401) | Cle fausse, expiree, ou en-tete absent |
| `FORBIDDEN` (403) | Cle valide mais sans acces a ce modele |
| `NOT_FOUND` (404) | URL de base ou chemin d'endpoint incorrect |
| `ENDPOINT_INVALID` | La reponse n'est pas du JSON : mauvaise URL |

L'endpoint final est construit ainsi : `VISION_API_BASE_URL` sans slash final,
plus `VISION_API_PATH`. `https://api.exemple.com/v1` et
`https://api.exemple.com/v1/` donnent le meme resultat, et `/v1/v1` n'est jamais
produit.

## Le modele ne voit pas les images

Symptomes : `MODEL_NO_VISION`, HTTP 400/415/422, ou reponse vide.

1. Verifier que l'identifiant du modele est exactement celui du catalogue du
   fournisseur.
2. Lancer `npx vision-bridge test` : il envoie un carre rouge et verifie que la
   reponse cite bien cette couleur.
3. Un modele qui repond correctement mais sans citer « rouge » n'a
   probablement pas traite l'image.

## Images refusees

| Code | Cause |
| --- | --- |
| `IMAGE_PATH_NOT_ALLOWED` | Chemin hors `VISION_ALLOWED_LOCAL_DIRS`, ou chemin relatif |
| `IMAGE_UNREACHABLE` | Fichier absent, URL 404, DNS impossible |
| `IMAGE_FORMAT_UNSUPPORTED` | GIF, HEIC, SVG, PDF, ou contenu non image |
| `IMAGE_TOO_LARGE` | Au-dela de `VISION_MAX_IMAGE_MB` |
| `IMAGE_SOURCE_INVALID` | Aucune source, plusieurs sources, ou SSRF bloque |

Les chemins locaux doivent etre absolus. Un lien symbolique qui sort des dossiers
autorises est refuse.

## Reseau et SSRF

Les URL http(s) vers `localhost`, les IP privees, link-local et les adresses de
metadonnees cloud sont bloquees. Pour tester contre un serveur local, definir
`VISION_ALLOW_PRIVATE_URLS=true` **uniquement** pendant le test.

## Cache et references

`IMAGE_REF_UNKNOWN` signifie que la reference a expire (30 minutes par defaut),
a ete supprimee, ou que le serveur a redemarre : le cache est en memoire.
Renvoyer la source de l'image pour obtenir une nouvelle reference.

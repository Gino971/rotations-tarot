# Rotations tarot

Application mobile autonome pour préparer les rotations de joueurs de tarot numérotés. Les onglets donnent accès aux réglages, aux placements, aux rencontres, au tirage des chanceux, au minuteur, à l’arbitrage et à l’aide. Les placements se recalculent après un changement de réglage et peuvent être consultés par joueur ou par table. La session reste enregistrée dans ce navigateur, sur cet appareil. Les fiches imprimées permettent d’inscrire les noms et les scores à la main ; l’application ne calcule pas les scores.

## Utilisation

Le site publié est accessible à https://gino971.github.io/rotations-tarot/.

Depuis ce dossier, lancer `npm start`, puis ouvrir http://localhost:4173 pour la version locale. Ne pas ouvrir directement `index.html` : le navigateur peut bloquer le chargement des commandes. Aucun téléchargement de dépendances n’est nécessaire. Un téléphone sur le même Wi-Fi peut consulter l’application à l’adresse `http://ADRESSE_IP_DU_MAC:4173` tant que le serveur reste lancé.

Pour une utilisation autonome sur les téléphones, publier la version préparée sur une adresse HTTPS, puis ouvrir cette adresse dans Safari et ajouter l’app à l’écran d’accueil en activant « Ouvrir comme app web » si proposé. Ouvrir ensuite l’app une première fois avec Internet, puis la rouvrir en mode avion pour vérifier l’installation. Après ce premier chargement, les fichiers et le calcul sont disponibles sur le téléphone : le Mac et le réseau ne sont plus nécessaires. La sauvegarde du plan reste locale à l’app ; il n’y a pas de synchronisation entre appareils. Si l’utilisateur efface les données de l’app ou si iOS les supprime, un nouveau chargement avec Internet sera nécessaire.

## Publication sur GitHub Pages

La nouvelle app doit avoir son propre dépôt, sans inclure le projet de tournoi d’origine. `npm run build` prépare uniquement les fichiers web dans `dist/`. Le dossier contient déjà le workflow `.github/workflows/pages.yml` qui lance les tests, prépare les fichiers puis publie avec GitHub Actions. Dans les paramètres Pages du nouveau dépôt, sélectionner la source « GitHub Actions ».

La préparation attribue au cache une version calculée à partir du contenu : chaque modification publiée déclenche une nouvelle installation des fichiers. L’app démarre directement depuis les fichiers conservés sur le téléphone et enregistre ses choix localement. Les icônes PNG permettent l’ajout à l’écran d’accueil sur iPhone.

L’accès par HTTP au Mac permet de tester, mais ne permet pas le cache hors ligne sur le téléphone. Utiliser l’adresse HTTPS de GitHub Pages pour installer la version autonome.

## Fiches de suivi

Le bouton « PDF / Canon PRINT » produit directement le PDF des fiches. Sur iPhone, utiliser « Partager le PDF », puis choisir Canon PRINT ; sinon enregistrer le PDF et l’ouvrir dans l’application d’impression. Dans la vue par joueur, un numéro sélectionné limite le PDF à ce joueur ; « Tous » prépare les fiches de tout le monde. Le document est créé sur l’appareil, y compris hors ligne, sans envoi du plan à un serveur.

Dans Placements, « Imprimer toutes les fiches » prépare les fiches de tous les joueurs. Pour une seule fiche, choisir un joueur précis dans la vue par joueur, puis utiliser le bouton d’impression individuel. Les fiches reprennent le tirage et les éventuelles permutations.

Le format est A4 portrait, avec quatre fiches par page en deux lignes de deux. Garder une seule page par feuille et une échelle de 100 % dans la fenêtre d’impression. Chaque fiche comporte le joueur, un espace pour son nom, la manche, la place compacte (N3 = Nord table 3), le score de la manche, le total cumulé et le total général. Six lignes de même hauteur sont prévues ; les lignes non utilisées restent vierges. Les scores et les totaux se remplissent sur papier. L’enregistrement en PDF est également disponible depuis la fenêtre d’impression.

## Règles reprises de l’application d’origine

- `movements.js` est une copie inchangée de `frontend/rotations.js`. L’application fonctionne sans accéder à l’ancien dossier.
- Tables de 4 : schémas Howell à 3 et 4 tables, mouvements normaux et exceptions de l’application de tournoi au-delà. Les petites configurations utilisent son mouvement Club.
- Le sélecteur de manches respecte les limites du mouvement : notamment 6 manches à 3 tables, 5 à 4 tables, 5 à 6 tables et 6 à 8 tables.
- Les répartitions affichent les tables à 4 en premier, puis celles à 3 ou à 5. Les catégories à zéro table sont omises. Les tables à 3 ont une place vide au Nord. Un joueur exclu est également proposé si l’effectif vaut 4k + 1.
- À 6, 7 et 11 joueurs, les tables mixtes ne sont pas proposées afin d’éviter les tables à 6 et les tables à 3 sans mort au Nord. Les répartitions disponibles sont calculées selon l’effectif. Une place supplémentaire à une table de 5 est affichée « Exempt 1 ».
- Les modes avec morts et tables mixtes utilisent désormais un calcul équilibré : après chaque manche, les nombres de passages aux tables avec mort, et séparément aux tables de cinq, diffèrent au maximum de un entre joueurs. Les passages aux tables à 3 sont également équilibrés. Plusieurs essais reproductibles et échanges de joueurs réduisent ensuite les rencontres répétées, en comptant tous les joueurs d’une même table, y compris les exempts. Le calcul privilégie les joueurs les moins souvent rencontrés et pénalise davantage les paires déjà réunies plusieurs fois. Il s’agit d’une recherche heuristique, sans garantie du minimum absolu. Ajouter une manche conserve les placements précédents. Les mouvements normaux de tables de quatre et les exclusions manuelles conservent leurs règles d’origine.
- Les morts occupent le Nord. Le traitement est aussi appliqué aux petites configurations où le moteur d’origine ne le faisait pas. Si un schéma Howell rassemble plusieurs morts à une table, les morts supplémentaires sont échangés avec le Nord de tables sans mort. Chaque joueur conserve un placement unique. À 5 joueurs, le choix des morts est désactivé : 3 morts ne peuvent pas occuper le Nord de 2 tables distinctes.
- En mode exclu, l’utilisateur choisit le joueur exclu dans les réglages de la première manche. Le plan de toutes les manches est préparé pour les autres joueurs ; le même joueur reste exclu. Sans ce choix, les places restent « À définir ». Le choix est sauvegardé sur l’appareil. Changer l’effectif l’efface ; ajouter des manches le conserve.
- Les numéros identifient les joueurs pendant toute la session. La première manche les place dans l’ordre Nord, Sud, Est, Ouest, en réservant les sièges des morts le cas échéant. Le bouton « Tirer au sort » attribue aléatoirement les numéros aux places initiales sans modifier la qualité des rotations. Le tirage est enregistré sur l’appareil et reste stable quand le nombre de manches change. Un nouveau tirage est déclenché uniquement par le bouton ; changer l’effectif rétablit l’ordre des numéros. Les exclusions manuelles portent toujours sur les numéros réels des joueurs.

## Vérification

`npm test` vérifie les effectifs de 4 à 400, toutes les répartitions disponibles, l’absence de joueurs manquants ou doublés, le placement des morts au Nord, les limites de manches, les exclusions manuelles et les manches en attente, ainsi que la conformité au moteur d’origine pour les tables de 4. Les tests hors ligne vérifient la mise en cache de tous les fichiers et icônes, le démarrage sans accès réseau, les chemins de GitHub Pages et la préservation des caches d’autres apps.

Aucun fichier du projet d’origine n’est modifié. Les sources, les documents et la configuration de publication sont contenus dans ce projet.

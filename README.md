# Sma3il Shop · Caisse scolaire

[Ouvrir Sma3il Shop](https://mo3aaaaaad.github.io/Caisse-ecole/)

La caisse partage les ventes, les statistiques, les produits et les coordonnées de virement via le serveur privé du responsable. Les ventes sont stockées localement puis synchronisées par HTTPS. Le PC doit rester allumé et connecté. La caisse ne vérifie pas les virements et ne déclenche aucun remboursement.

## Installer et activer

1. Dans Safari sur iPhone, choisir **Partager → Sur l’écran d’accueil → Ajouter**. Ouvrir depuis l’icône, avec Internet.
2. Le vendeur saisit le mot de passe commun puis son nom. Réutiliser le même nom sur plusieurs appareils ouvre le même profil sans déconnecter les autres appareils. Deux vendeurs différents doivent choisir des noms distincts.
3. L’administrateur saisit son mot de passe puis son code privé. Plusieurs sessions peuvent coexister, chacune pendant 24 heures.
4. Garder le mot de passe commun confidentiel. Toute personne qui le connaît peut reprendre un profil vendeur en saisissant son nom et agir sur ses ventes. Dans **Réglages → Administration centrale → Appareils et accès**, le bannissement suspend le profil sur tous ses appareils dès leur prochaine synchronisation. La révocation ferme toutes ses sessions mais permet une nouvelle inscription.

## Passage depuis la v13

Conserver la même installation et ne pas effacer les données du site. L’ancienne base reste séparée. Si les coordonnées sont préremplies sur l’appareil administrateur, vérifier le bénéficiaire et l’IBAN avant confirmation.

Dans **Historique → Données locales de la v13**, enregistrer les ventes de chaque ancien appareil et transmettre les fichiers au responsable en privé. L’administrateur peut importer directement celles de sa propre installation et comparer le catalogue v13 dans les réglages. Ne pas importer de ventes de test.

## Export et restauration

Depuis **Historique → Exporter**, l’administrateur peut télécharger ou partager les ventes globales en Excel ou JSON. Attendre la synchronisation de tous les appareils. Utiliser **Importer les ventes JSON** pour fusionner des sauvegardes de confiance. Les identifiants déjà présents sont conservés et les conflits signalés.

Les ventes annulées restent traçables. Un vendeur peut annuler ses propres ventes pendant trois minutes. En cas de conflit ou d’annulation reçue hors délai, faire vérifier l’archive de récupération par l’administrateur.

## Confidentialité

L’application ne chiffre pas elle-même IndexedDB. Protéger l’accès à l’appareil. Les exports de ventes contiennent les identifiants vendeurs. Utiliser des pseudonymes et conserver les fichiers uniquement entre vendeurs autorisés. Importer uniquement des sauvegardes de confiance, car leur provenance ne peut pas être authentifiée.

Le navigateur partage le stockage entre les sites de même origine, y compris les autres projets servis sous le même domaine GitHub Pages. Réserver ce domaine aux applications de confiance. Avant tout changement de domaine, sauvegarder les ventes et le catalogue.

Les scripts QR sont contrôlés par empreinte SHA-384 dans `index.html`. Lors d’une mise à jour, vérifier les sources avant de renouveler leurs empreintes et changer la version du cache dans `sw.js`.

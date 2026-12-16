# Sma3il Shop · Caisse scolaire

[Ouvrir la caisse sur iPhone](https://mo3aaaaaad.github.io/Caisse-ecole/)

Cette caisse fonctionne hors ligne après le premier chargement. Elle propose 22 produits, des suppléments et des ventes personnalisées. Chaque appareil conserve son catalogue, sa configuration et son historique dans IndexedDB. Aucune synchronisation automatique entre vendeurs.

## Installer sur iPhone

1. Ouvrir le lien ci-dessus dans Safari avec une connexion Internet.
2. Appuyer sur **Partager → Sur l’écran d’accueil**, puis **Ajouter**. Si Safari propose **Ouvrir comme app web**, activer cette option.
3. Ouvrir l’icône Sma3il Shop en ligne et laisser les ressources se charger. Configurer la caisse depuis cette icône puis tester la réouverture en mode avion.

## Activation et première configuration

À la première ouverture de cette version sur chaque installation, saisir le mot de passe d’activation commun remis séparément par le responsable. Une installation déjà configurée retrouve directement ses données après activation. Sur un nouvel appareil, poursuivre avec la configuration ci-dessous.

L’activation est mémorisée dans IndexedDB sur cet appareil, indépendamment de tout accès administrateur. Elle n’est pas incluse dans les sauvegardes. Une nouvelle installation ou un effacement des données du site peut nécessiter une nouvelle activation. Ne jamais effacer les données pour mettre à jour l’application.

Le contrôle local utilise une empreinte PBKDF2-SHA-256 avec sel aléatoire et 600 000 itérations. Il limite l’accès à l’interface et ne chiffre ni le catalogue public ni les données locales. Il peut être contourné en modifiant le code de l’application. Utiliser une phrase de passe longue et unique.

Sur chaque appareil, saisir le nom du bénéficiaire, son IBAN et un identifiant vendeur distinct. Vérifier les coordonnées avant validation car elles seront verrouillées. Ne jamais les ajouter aux fichiers du dépôt.

Pour les virements, le QR SEPA contient le bénéficiaire, l’IBAN et le montant sans communication. Le vendeur confirme manuellement après avoir consulté la confirmation présentée par le client. La caisse ne vérifie pas la réception des fonds. Les paiements en attente peuvent être traités dans **Historique**.

## Dons facultatifs

En espèces, cocher la case uniquement à la demande du client. Le don proposé correspond à toute la monnaie. Un montant inférieur laisse la différence à rendre. Par virement, choisir « Aucun don » ou un montant avant le scan. Si le don change, scanner uniquement le dernier QR et valider un seul virement.

Le chiffre d’affaires couvre les produits. Le total encaissé additionne ventes et dons confirmés. Les anciens tickets restent valides avec un don nul. Mettre à jour chaque appareil avant de fusionner les fichiers de ventes contenant des dons.

## Sauvegarder et exporter

- Dans **Historique → Exporter**, choisir **Exporter les ventes JSON**, puis **Télécharger** ou **Partager** pour enregistrer une sauvegarde dans Fichiers. Le faire après chaque session sur chaque appareil.
- Pour restaurer ou regrouper les ventes, choisir **Importer les ventes JSON**. Les doublons sont ignorés et les conflits signalés. La version locale est conservée.
- Choisir **Exporter en Excel** pour obtenir l’historique, les produits vendus, la comptabilité et la synthèse. Seules les ventes confirmées contribuent au chiffre d’affaires.
- Pour transférer les produits et photos, utiliser **Réglages → Gestion des produits → Exporter le catalogue JSON**. Sur l’autre appareil, importer ce fichier et vérifier l’aperçu.

Conserver les sauvegardes hors du dépôt. La suppression des données du site ou la perte de l’appareil peut effacer les données locales.

## Confidentialité

L’application ne chiffre pas elle-même IndexedDB. Protéger l’accès à l’appareil. Les exports de ventes contiennent les identifiants vendeurs. Utiliser des pseudonymes et conserver les fichiers uniquement entre vendeurs autorisés. Importer uniquement des sauvegardes de confiance, car leur provenance ne peut pas être authentifiée.

Le navigateur partage le stockage entre les sites de même origine, y compris les autres projets servis sous le même domaine GitHub Pages. Réserver ce domaine aux applications de confiance. Avant tout changement de domaine, sauvegarder les ventes et le catalogue.

Les scripts QR sont contrôlés par empreinte SHA-384 dans `index.html`. Lors d’une mise à jour, vérifier les sources avant de renouveler leurs empreintes et changer la version du cache dans `sw.js`.

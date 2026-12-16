# Élan · Caisse scolaire

[Ouvrir la caisse sur iPhone](https://enyubxl.github.io/Caisse-ecole/)

Cette caisse fonctionne hors ligne après le premier chargement. Elle propose 22 produits, des suppléments et des ventes personnalisées. Chaque appareil conserve son catalogue, sa configuration et son historique dans IndexedDB. Aucune synchronisation automatique entre vendeurs.

## Installer sur iPhone

1. Ouvrir le lien ci-dessus dans Safari avec une connexion Internet.
2. Appuyer sur **Partager → Sur l’écran d’accueil**, puis **Ajouter**. Si Safari propose **Ouvrir comme app web**, activer cette option.
3. Ouvrir l’icône Élan en ligne et laisser les ressources se charger. Configurer la caisse depuis cette icône puis tester la réouverture en mode avion.

## Première configuration

Sur chaque appareil, saisir le nom du bénéficiaire, son IBAN et un identifiant vendeur distinct. Vérifier les coordonnées avant validation car elles seront verrouillées. Ne jamais les ajouter aux fichiers du dépôt.

Pour les virements, le QR SEPA contient le bénéficiaire, l’IBAN et le montant sans communication. Le vendeur confirme manuellement après avoir consulté la confirmation présentée par le client. La caisse ne vérifie pas la réception des fonds. Les paiements en attente peuvent être traités dans **Historique**.

## Sauvegarder et exporter

- Dans **Historique → Exporter**, choisir **Exporter les ventes JSON**, puis **Télécharger** ou **Partager** pour enregistrer une sauvegarde dans Fichiers. Le faire après chaque session sur chaque appareil.
- Pour restaurer ou regrouper les ventes, choisir **Importer les ventes JSON**. Les doublons sont ignorés et les conflits signalés. La version locale est conservée.
- Choisir **Exporter en Excel** pour obtenir l’historique, les produits vendus, la comptabilité et la synthèse. Seules les ventes confirmées contribuent au chiffre d’affaires.
- Pour transférer les produits et photos, utiliser **Réglages → Gestion des produits → Exporter le catalogue JSON**. Sur l’autre appareil, importer ce fichier et vérifier l’aperçu.

Conserver les sauvegardes hors du dépôt. La suppression des données du site ou la perte de l’appareil peut effacer les données locales.

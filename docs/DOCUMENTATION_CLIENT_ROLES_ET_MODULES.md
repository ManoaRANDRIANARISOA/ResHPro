# 📖 Guide & Documentation Client — ResHPro / ResiPro

Bienvenue dans le guide complet d'utilisation de **ResHPro**, la plateforme de gestion hôtelière et de restauration multi-établissements de nouvelle génération.

---

## 📑 Sommaire
1. [Architecture & Isolation Multi-Établissement](#1-architecture--isolation-multi-%C3%A9tablissement)
2. [Matrice des 12 Rôles Métier & Permissions](#2-matrice-des-12-r%C3%B4les-m%C3%A9tier--permissions)
3. [Module Hébergement & Formules de Séjour](#3-module-h%C3%A9bergement--formules-de-s%C3%A9jour)
4. [Module Facturation & Conformité Fiscale](#4-module-facturation--conformit%C3%A9-fiscale)
5. [Module Restaurant, Fiches Techniques & Qualité](#5-module-restaurant-fiches-techniques--qualit%C3%A9)
6. [Gestion Centralisée des Stocks](#6-gestion-centralis%C3%A9e-des-stocks)

---

## 1. Architecture & Isolation Multi-Établissement

ResHPro repose sur une architecture Cloud Firestore en temps réel :
- **Chaque établissement possède son espace étanche** accessible via son URL personnalisée : `https://domaine.app/{nom_etablissement}/...` (ex : `/demo`, `/okalodge`, `/kanana`).
- **Aucune interférence** : Les clients, chambres, tables, menus, stocks et factures sont cloisonnés et sécurisés.

---

## 2. Matrice des 12 Rôles Métier & Permissions

Chaque collaborateur dispose d'un compte avec un rôle précis adapté à sa fonction :

| Rôle Métier | Hébergement | Restaurant | Stock | Facturation | Rapports | Description du Poste |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Admin** | Total | Total | Total | Total | Total | Administrateur technique et supervision complète. |
| **Direction** | Total | Total | Lecture | Total | Total | Direction générale, vision globale et validation financière. |
| **Responsable Hébergement** | Total | Lecture | Modif. | Lecture | Lecture | Supervision du pôle hébergement, chambres et réservations. |
| **Réception / Accueil** | Modif. | Aucun | Lecture | Création | Aucun | Check-in / check-out, saisie des séjours et encaissements client. |
| **Responsable Restaurant** | Lecture | Total | Modif. | Lecture | Lecture | Gestion de la salle, du menu, des événements et des cartes. |
| **Chef de Salle / Maître d'Hôtel** | Aucun | Modif. | Lecture | Création | Lecture | Organisation des tables, service en salle et facturation resto. |
| **Staff Restaurant / Serveur** | Aucun | Modif. | Lecture | Aucun | Aucun | Prise de commandes sur table et suivi du service. |
| **Chef Cuisinier / Cuisine** | Aucun | Modif. | Modif. | Aucun | Aucun | Préparation des commandes, fiches techniques et stocks cuisine. |
| **Barman / Bar** | Aucun | Modif. | Modif. | Aucun | Aucun | Gestion du bar, cocktails et stocks de boissons. |
| **Comptoir / Caisse** | Lecture | Modif. | Lecture | Création | Lecture | Vente directe, encaissements rapides et clôtures journalières. |
| **Économat / Gestionnaire Stock** | Lecture | Lecture | Total | Aucun | Lecture | Réapprovisionnements, inventaires et gestion des écarts. |
| **Comptable / Trésorerie** | Lecture | Lecture | Lecture | Total | Total | Gestion financière, états comptables, relances et bilans. |

---

## 3. Module Hébergement & Formules de Séjour

### A. Catégories de Chambres Personnalisables
- L'établissement peut créer et nommer librement ses catégories (*Standard, Suite VIP, Bungalow Vue Mer, Villa Familiale, Dortoir, etc.*) depuis la page **Hébergement ➔ Tarifs**.
- Les tarifs de base par nuitée et les capacités d'accueil sont configurables en Ariary (Ar).

### B. Formules & Packs de Séjour
L'établissement peut configurer ses offres forfaitaires :
- **Chambre Seule** : Nuitée standard simple.
- **Formule Petit-Déjeuner (B&B)** : Supplément par personne / par nuit.
- **Formule Demi-Pension** : Petit-déjeuner + Dîner par personne / par nuit.
- **Formule Pension Complète** : Ensemble des repas par personne / par nuit.
- **Forfait Séjour Sur-Mesure** : Montant forfaitaire fixe pour le séjour (ex : *Pack Romance, Forfait Weekend*).

### C. Réservation & Simulation en Direct
- Lors de la réservation sur le planning dynamique, le réceptionniste choisit la chambre, les dates, le nombre de personnes et la **Formule / Pack**.
- L'interface calcule en temps réel le total estimé : `Coût chambre + Supplément Formule = Total Séjour`.

### D. Répertoire & Fichier Clients (CRM Centralisé)
Accessible sous `/{tenantId}/hebergement/clients` :
- **Source unique de vérité** : C'est le module dédié à la création, qualification et mise à jour de l'ensemble des fiches clients (coordonnées, agences partenaires, canal d'origine, segmentation).
- **Règles de saisie & Champs obligatoires** :
  - **Nom complet \*** : Obligatoire pour garantir l'identification et l'intégrité de la facturation.
  - **Convention si nom inconnu** : Si l'identité exacte n'est pas encore connue (ex : client de passage sans fiche nominative, groupe sans rooming list définitive), l'application propose un remplissage rapide en 1 clic :
    - `« - »` : Tiret conventionnel PMS signifiant *Non spécifié / En attente*.
    - `« Client de passage »` : Pour les consommateurs ou passants au comptoir.
- **Sécurités & Notifications** :
  - Blocage immédiat avec message d'aide explicite en rouge si le champ obligatoire est vide.
  - Notifications instantanées de succès (*Toast vert*) dès l'enregistrement des modifications.
### E. Planning Interactif, Séjours Multi-Chambres & Guidage Visuel
- **Fusion intelligente des nuitées consécutives** : Les tranches consécutives d'une même chambre sont automatiquement consolidées en une seule période claire (ex : `23/10 → 25/10 (2 nuits)`) au lieu de lignes redondantes.
- **Suppression du bruit visuel `(1n)`** : Les séjours d'une seule nuit affichent uniquement leurs dates de début et fin sans tag superflu.
- **Badge « Groupe (X ch.) »** : Les réservations de groupe partageant la même période affichent un badge synthétique élégant.
- **Guidage visuel par pulsation douce** : Au survol ou à l'ouverture d'un dossier, les cellules associées pulsent délicatement sur le planning pour orienter le regard sans fatigue visuelle.
- **Horodatage officiel UTC+3 Madagascar** : Élimination absolue des décalages d'un jour causés par les fuseaux horaires des appareils clients.

---

## 4. Module Facturation & Conformité Fiscale

Accessible sous `/{tenantId}/financier` :

### A. Mentions Légales & Fiscale Automatiques
- **NIF & STAT** de l'établissement rattaché, avec logo et coordonnées officielles.
- Bouton de mise à jour instantanée des données fiscales de l'établissement.

### B. Prise en Compte des Agences de Voyage
- Possibilité d'associer chaque client à son agence de voyage partenaire.
- Filtres rapides : *Toutes*, *Clients Directs*, *Factures Agences*.

### C. Remises Commerciales Réglementées (0 à 10%)
- Possibilité d'accorder un rabais commercial plafonné à 10% avec calcul automatique du sous-total, de la remise et du Net TTC.

### D. Export & Impression PDF A4 Haute Définition
- Génération d'une facture A4 soignée et prête pour l'impression, comprenant les coordonnées, le détail des lignes, le mode de règlement et l'espace de signature/tampon.

### E. Séparation Stricte Proformas vs Factures Définitives
- **Série dédiée aux proformas** : Numérotation autonome `PRO-2026-XXXX` pour préserver l'ordre chronologique strict sans rupture de la séquence officielle `RESI-2026-XXXX`.
- **Intégrité des stocks** : Sortie de stock lors de la confirmation d'une proforma et réintégration automatique lors d'une annulation.
- **Règle d'or « 1 Réservation = 1 Facture »** : Verrouillage strict contre les doublons accidentels de facturation.

---

## 5. Module Restaurant, Fiches Techniques & Qualité

### A. Plan de Salle Interactif & Gestion du Service
- **Plan de salle visuel** : Suivi en direct du statut des tables (Libre, Occupée, Commande en cours, Addition demandée, Libérée).
- **Prise de commande & envoi en cuisine** : Les serveurs saisissent les commandes sur table ou au comptoir.

### B. Fiches Techniques de Cuisine & Coûts selon les Normes CHR
Dans le secteur de l'hôtellerie-restauration (normes internationales et CHR), la gestion des coûts repose sur des règles de gestion rigoureuses :

#### 1. Rôle Fondamental de la Fiche Technique : Le Coût Matière (Food Cost)
- La fiche technique standard quantifie le **Coût Matière Première Direct** :
  $$\text{Coût Matière} = \sum (\text{Quantité Nette Ingrédient} \times \text{Prix Unitaire d'Achat})$$
- Elle permet au Chef de cuisine et au Gestionnaire de calibrer précisément le portionnement et d'éviter les dérives de grammage.

#### 2. Comment sont gérés les Fluides (Gaz, Eau, Électricité) et la Main-d'œuvre ?
- **Pourquoi ils ne sont pas calculés plat par plat ?**
  En exploitation réelle, mesurer les litres d'eau pour cuire des légumes ou les mètres cubes de gaz pour saisir une viande est techniquement impraticable et sans valeur opérationnelle pour la brigade de cuisine.
- **La Méthode Standard de l'Industrie : Le Coefficient Multiplicateur & Ratios Cibles**
  Le pilotage économique d'un restaurant s'effectue par la structure des ratios globaux :
  - **Taux de Coût Matière Cible (Food Cost %)** : Généralement fixé entre **25% et 32%** du Prix de Vente HT.
  - **Marge Brute Restaurant (68% à 75% du CA HT)** : Elle est calibrée pour absorber l'ensemble des autres coûts de l'établissement :
    - **Masse Salariale & Rémunérations (Personnel salle & cuisine)** : 30% à 35% du CA.
    - **Frais Généraux & Fluides (Gaz, électricité froid/cuisson, eau, entretien, loyer)** : 15% à 20% du CA.
    - **Marge Nette & Bénéfice d'Exploitation (Rémunération du capital)** : 12% à 18% du CA.
  - **Coefficient Multiplicateur Conseillé** : $\text{Prix de Vente Conseillé} = \text{Coût Matière} \times 3.5 \text{ à } 4.2$.
- **Option Analytique (Coût de Revient Complet / Événements & Banquets)** :
  Pour les prestations forfaitaires ou traiteur, un **forfait fluide** (ex: 3% à 5% de la matière ou 500 Ar/couvert) et un **coût main-d'œuvre directe (MOD)** (Temps de préparation $\times$ coût horaire) peuvent être appliqués pour dégager un coût de revient intégral.

---

### C. Contrôle Qualité, Rentabilité & Analyse des Pertes (Anti-Coulage)

Le module **Qualité & Rentabilité** (accessible sous `/resto/ecarts`) est l'outil d'audit financier de l'établissement :

#### 1. Le Principe du Stock Théorique Automatisé
- Dès qu'un plat ou une boisson est commandé et servi, le système décrémente automatiquement les ingrédients du stock selon les grammages exacts de la fiche technique.
- Le **Stock Théorique** représente la quantité exacte qui devrait physiquement se trouver dans les réserves :
  $$\text{Stock Théorique} = \text{Stock Initial} + \text{Achats Réceptionnés} - \text{Sorties Ventes Théoriques}$$

#### 2. L'Inventaire Physique à l'Aveugle (Sécurité Maximale)
- Les équipes de terrain (serveurs, barman, commis) effectuent leur comptage physique sur l'interface sans voir le stock théorique calculé.
- Cette dissociation élimine tout risque de falsification ou d'ajustement complaisant des chiffres lors du comptage.

#### 3. Traçabilité des Pertes Justifiées (Casses & Avaries)
- Tout incident d'exploitation est consigné en temps réel avec motif, quantité et horodatage :
  - *Casse de bouteille ou verre lors du service.*
  - *Avarie ou panne de groupe frigorifique.*
  - *Péremption ou parage excessif d'une pièce de viande.*
- Ces quantités déclarées sont isolées dans le calcul pour ne pas pénaliser injustement l'équipe.

#### 4. Diagnostic des Pertes Inexpliquées & Top 5 Financier
- Le système calcule la fuite nette :
  $$\text{Écart Brut} = \text{Stock Réel (Compté)} - \text{Stock Théorique}$$
  $$\text{Perte Inexpliquée (Qté)} = |\text{Écart Négatif}| - \text{Pertes Justifiées}$$
  $$\text{Perte Financière Inexpliquée (Ar)} = \text{Perte Inexpliquée} \times \text{Prix Unitaire d'Achat}$$
- **Top 5 Visuel** : La Direction visualise immédiatement les 5 produits causant les pertes financières les plus lourdes, permettant d'arbitrer sans délai (recadrage du portionnement en cuisine, détection de coulage ou de vol).

---

## 6. Gestion Centralisée des Stocks & Économat

- **Stock Hébergement** : Structuré par pôle d'activité :
  - *Linge & Literie* : Draps, taies, alèses, serviettes grand bain, tapis de bain.
  - *Produits d'accueil & Hygiène* : Savonnettes, gels douche, shampoings, kits dentaires.
  - *Entretien & Ménage* : Papier toilette, désinfectants, sacs poubelle, éponges.
  - *Petit Déjeuner & Room Service* : Consommables alimentaires du pôle hébergement.
- **Stock Restaurant** : Ingrédients catégorisés (*Viandes, Poissons, Légumes, Féculents, Épicerie, Boissons, Vins & Spiritueux*).
- **Système d'Alertes Centralisé** :
  - *Alerte Stock Faible* : Déclenchée dès que le stock descend sous le seuil minimum configuré.
  - *Alerte Rupture* : Indique un stock épuisé (0) pour réapprovisionnement d'urgence.

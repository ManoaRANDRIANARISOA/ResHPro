# ARCHITECTURE DECISIONS — ResHPro (Contrat Multi-Lots)

> **Statut :** Contrat d'architecture validé en ouverture du Lot 0 (`lot-0-socle-staging`).  
> **Base de référence :** [AUDIT_HYDROGEN_TERRAIN.md](../audit%20sonus/AUDIT_HYDROGEN_TERRAIN.md) (`HEAD` de départ `27941e8`).  
> **Objectif :** Sanctuariser les décisions métier et techniques afin de prévenir toute dérive ou régression d'un lot à l'autre, en particulier pour la production **Oka Lodge** et le respect des quotas gratuits **Firebase Spark** / **Netlify**.

---

## ADR-001 — Normes métier configurables par tenant (`config/main`)

Afin d'éviter les divergences entre documentation, UI Hébergement et UI Finance, chaque règle métier sujette à variation inter-établissements est portée par `tenants/{tenantId}/config/main` avec valeurs de repli sûres pour Oka Lodge :

| Clé dans `config/main` | Valeurs autorisées | Défaut Oka Lodge | Portée |
|---|---|---|---|
| `policies.dircomScope` | `"all" \| "own"` | `"all"` | Unifie l'accès DirCom entre `GestionChambres`, `Financier` (liste, KPIs et `uninvoicedReservations`) et futures règles serveur. |
| `policies.billingMode` | `"per_stay" \| "per_reservation"` | `"per_stay"` | En `"per_stay"`, l'isolation `hasDefinitiveInvoice` / `getActiveProforma` s'évalue au niveau `stayId` (avec vérification stricte du parent `reservationId`) et non globalement sur toute la réservation. |
| `hebergementTaxes[].scope` | `"per_reservation" \| "per_stay" \| "per_night_per_room"` | Configurable (fixe = `"per_reservation"`) | Empêche la multiplication involontaire d'une taxe forfaitaire unique par le nombre de séjours sur une réservation multi-chambres. |
| `subscription.graceDays` | `number` (>= 0) | `5` | Durée de grâce B2B en jours civils après `endDate` (calculée sans décalage `-0` / fuseau local). |
| `subscription.expiredMode` | `"blocked" \| "readonly"` | `"blocked"` | Comportement UI et garde lors de l'expiration post-grâce (`SubscriptionBlockedScreen` ou mode lecture seule). |

---

## ADR-002 — Stratégie RBAC & Abonnement « 0 Lecture Spark »

- **Interdiction des `get()` systématiques dans `firestore.rules` :** ajouter un `get(/databases/.../config/main)` dans les règles Firestore doublerait ou triplerait la consommation de lectures sur le plan gratuit Spark (50 000 lectures/jour) et casserait l'usage hors-ligne.
- **Portage par Firebase Auth Custom Claims :** `tenantId`, `role`, `superAdmin` et `subUntil` (date/timestamp d'expiration incluant la grâce ou statut `suspended`) sont émis dans le token signé côté Backend Express (`server/routes/users.ts`, `server/routes/superadmin.ts`).
- **Révocation effective :** `server/middleware/auth.ts` doit vérifier `verifyIdToken(token, true)` (`checkRevoked: true`) lors des opérations sensibles et révoquer les refresh tokens (`revokeRefreshTokens`) lors de la suspension ou suppression d'un compte.

---

## ADR-003 — Règle « Oka Lodge Safe » (0 disparition de données legacy)

- **Interdiction de `where("archivedAt", "==", null)` sur les collections legacy :** dans Firestore, un document existant qui ne possède *pas* le champ `archivedAt` n'est **jamais retourné** par une clause `where("archivedAt", "==", null)`. Les documents historiques d'Oka Lodge (`chambres`, `clients`, `menu`, `stock`, `utilisateurs`, `factures`, `reservations`) en étant dépourvus disparaîtraient silencieusement.
- **Règle d'implémentation :**
  - Pour les petites tables référentielles (< 200 documents : `chambres`, `tables`, `menu`, `stock`, `employes`, `utilisateurs`), filtrer `!doc.archivedAt` côté client après lecture.
  - Pour les collections volumineuses, n'introduire un filtre serveur sur champ dédié qu'après un backfill additif vérifié et idempotent sur staging puis production.
- **Adaptateurs de lecture obligatoires :** toute lecture doit rester rétrocompatible avec :
  - Réservations plates (`chambreId` seul), `chambreIds[]`, `chambresDetails[]` et `stays[]` ;
  - Factures historiques sans `typeDocument` (`!typeDocument` et hors préfixe `PRO-` ⇒ facture officielle) ;
  - Produits stock sans `stockTheorique` (`stockTheorique ?? stock`), `prixUnitaire` ou `pertesJustifiees` ;
  - Utilisateurs sans `statut` (défaut `"Actif"`) et dont l'ID document Firestore peut différer de l'UID Auth ;
  - Doubles champs `ChambreMaintenance` (`start/end` et `dateDebut/dateFin`).

---

## ADR-004 — Politique Logout, Cache React Query & IndexedDB (Poste partagé)

- Lors de toute déconnexion explicite (`logout`) ou changement de `tenantId` / compte utilisateur :
  1. Vider intégralement le cache mémoire TanStack Query (`queryClient.clear()`), et préfixer toutes les `queryKey` par `[tenantId, uid, ...]`.
  2. Fermer proprement le client Firestore puis purger le cache disque local : `await terminate(db)` puis `await clearIndexedDbPersistence(db)`.
  3. Déclencher immédiatement un rechargement complet de l'application (`window.location.assign(...)`) afin de recréer une instance `Firestore` propre — **ne jamais tenter de réutiliser ou reconnecter une session après `terminate(db)` sans rechargement complet**.

---

## ADR-005 — Compatibilité progressive Hors-Ligne

- Dans le SDK Web Firebase Firestore, **`runTransaction` échoue immédiatement sans réseau** et n'est pas mis en file d'attente offline.
- **Décision :** abandonner progressivement `runTransaction` côté client (actuellement utilisé dans `generateSequentialDocumentNumber`) au profit de :
  1. Brouillons et opérations métier locales idempotentes (`writeBatch`, identifiants UUID globaux, journal `mouvements-stock` append-only) compatibles offline ;
  2. Émission fiscale officielle séquentielle (`RESI-YYYY-XXXX`) exécutée transactionnellement côté **Backend Express / Cloud Function** (ou via numérotation provisoire `OFF-*` réconciliée à la reconnexion).

---

## ADR-006 — Socle Outillage, Build Netlify & Staging (Lot 0)

- **Gestionnaire unique :** `pnpm` (`10.14.0`, `packageManager` déclaré dans `package.json`), aligné dans `netlify.toml` (`command = "pnpm run build:client"`) et suppression de `package-lock.json` désynchronisé.
- **Version Node :** `NODE_VERSION = "22"` sur Netlify (`engines.node: ">=22.0.0 <25.0.0"` dans `package.json` pour tolérer Node 22 en CI et Node 24 en poste local sans bloquer l'installation).
- **Environnements Firebase :** séparation stricte par `.firebaserc` (`default` et `staging` → `reshpro-staging`), `firebase.json` (émulateurs locaux Auth `:9099`, Firestore `:8080`, UI `:4000`), et connexion émulateurs activée **exclusivement** quand `VITE_USE_FIREBASE_EMULATORS === "true"`.
- **Sécurité scripts :** aucun mot de passe littéral dans Git ; garde partagé (`scripts/_guard.mjs`) exigeant `--confirm` et `--project=<id>` avec blocage explicite des projets de production hors `--allow-prod-explicit`.

---

## ADR-007 — Gouvernance ESN & Modularité incrémentale (Lot 5B)

- **Séparation domaine / UI :** toute règle métier non triviale (calculs fiscaux, disponibilité hébergement, rapports financiers, validation événements, conversions d'unités stock, calcul de paie, brouillons de pointages, journal des paiements) vit en fonctions pures testables dans `shared/domain/*` (`hebergementBilling`, `hebergementAvailability`, `financialReports`, `evenements`, `stockUnits`, `rhPayroll`, `pointageDrafts`, `paiements`), découplées des vues JSX et des hooks Firestore.
- **Typage strict progressif :** `tsconfig.strict.json` (`strict: true`, `noImplicitAny: true`, `strictNullChecks: true`, `noFallthroughCasesInSwitch: true`) couvre en continu `shared/**/*.ts`, `server/**/*.ts` et les utilitaires critiques (`client/lib/queryKeys.ts`, `client/lib/exportSanitizers.ts`) via `pnpm run typecheck:strict`, avant extension future aux pages UI sans big-bang.
- **Hygiène des dépendances & composants :** toute nouvelle dépendance ou composant UI partagé doit avoir un consommateur actif vérifié ; les composants hors graphe et librairies inutilisées sont proscrits afin de préserver les budgets réseau/bundle.

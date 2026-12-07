Je vais inventorier le dépôt pour établir le contrat de couverture, puis examiner chaque sous-système sans modifier de fichier.


### Étape 1 — Contrat de couverture

L’inventaire contient **192 fichiers**, dont **154 fichiers JavaScript/TypeScript totalisant 41 264 lignes physiques** — commentaires et lignes vides inclus. Le dépôt comporte des modifications locales et des fichiers non suivis : l’audit portera sur **l’état de travail actuel**, sans y toucher.

| ID | Sous-système et frontière de responsabilité | Fichiers clés | Statut initial |
|---|---|---|---|
| S01 | Socle frontend : démarrage, routes, navigation, thème et composants UI | [client/App.tsx](file:///C:/wrk/ResHPro/client/App.tsx), [AppLayout.tsx](file:///C:/wrk/ResHPro/client/layout/AppLayout.tsx), [global.css](file:///C:/wrk/ResHPro/client/global.css) | En attente de revue |
| S02 | Identité et permissions côté interface : session Firebase, rôles, guards | [AuthContext.tsx](file:///C:/wrk/ResHPro/client/contexts/AuthContext.tsx), [firebase-auth.ts](file:///C:/wrk/ResHPro/client/services/firebase-auth.ts), [useRBAC.ts](file:///C:/wrk/ResHPro/client/hooks/useRBAC.ts), [RouteGuard.tsx](file:///C:/wrk/ResHPro/client/components/RouteGuard.tsx) | En attente de revue |
| S03 | Tenants et abonnements : configuration, modules, suspension, administration globale | [TenantContext.tsx](file:///C:/wrk/ResHPro/client/contexts/TenantContext.tsx), [shared/tenant.ts](file:///C:/wrk/ResHPro/shared/tenant.ts), [superadmin/Dashboard.tsx](file:///C:/wrk/ResHPro/client/pages/superadmin/Dashboard.tsx) | En attente de revue |
| S04 | Persistance : connexion Firestore, chemins, opérations génériques et règles d’accès | [firebase.ts](file:///C:/wrk/ResHPro/client/services/firebase.ts), [firestore/utils.ts](file:///C:/wrk/ResHPro/client/services/firestore/utils.ts), [firestore.rules](file:///C:/wrk/ResHPro/firestore.rules) | En attente de revue |
| S05 | Backend : Express, vérification des jetons, gestion des comptes et tenants | [server/index.ts](file:///C:/wrk/ResHPro/server/index.ts), [middleware/auth.ts](file:///C:/wrk/ResHPro/server/middleware/auth.ts), [routes/users.ts](file:///C:/wrk/ResHPro/server/routes/users.ts), [routes/superadmin.ts](file:///C:/wrk/ResHPro/server/routes/superadmin.ts) | En attente de revue |
| S06 | Hébergement : chambres, séjours, disponibilité, tarifs et dates hôtelières | [GestionChambres.tsx](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx), [Tarifs.tsx](file:///C:/wrk/ResHPro/client/pages/hebergement/Tarifs.tsx), [reservations.ts](file:///C:/wrk/ResHPro/client/services/firestore/reservations.ts), [hotelDates.ts](file:///C:/wrk/ResHPro/shared/hotelDates.ts) | En attente de revue |
| S07 | Référentiel clients : création, dédoublonnage, suppression et relations | [Clients.tsx](file:///C:/wrk/ResHPro/client/pages/hebergement/Clients.tsx), [firestore/clients.ts](file:///C:/wrk/ResHPro/client/services/firestore/clients.ts) | En attente de revue |
| S08 | Restaurant et événements : salle, commandes, carte, banquets | [restaurant/Plan.tsx](file:///C:/wrk/ResHPro/client/pages/restaurant/Plan.tsx), [commandes.ts](file:///C:/wrk/ResHPro/client/services/firestore/commandes.ts), [evenements.ts](file:///C:/wrk/ResHPro/client/services/firestore/evenements.ts) | En attente de revue |
| S09 | Stocks et coûts : mouvements, inventaires, recettes et écarts | [firestore/stock.ts](file:///C:/wrk/ResHPro/client/services/firestore/stock.ts), [fiches-techniques.ts](file:///C:/wrk/ResHPro/client/services/firestore/fiches-techniques.ts), [AnalyseEcarts.tsx](file:///C:/wrk/ResHPro/client/pages/restaurant/AnalyseEcarts.tsx) | En attente de revue |
| S10 | Finance : proformas, factures, règlements et rapports | [Financier.tsx](file:///C:/wrk/ResHPro/client/pages/Financier.tsx), [factures.ts](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts), [RapportsFinanciers.tsx](file:///C:/wrk/ResHPro/client/pages/financier/RapportsFinanciers.tsx) | En attente de revue |
| S11 | RH : personnel, planning, présence, avances et paie | [rh/index.tsx](file:///C:/wrk/ResHPro/client/pages/rh/index.tsx), [firestore/rh.ts](file:///C:/wrk/ResHPro/client/services/firestore/rh.ts) | En attente de revue |
| S12 | Restitution : tableaux de bord, exports, impression | [Dashboard.tsx](file:///C:/wrk/ResHPro/client/pages/Dashboard.tsx), [export.ts](file:///C:/wrk/ResHPro/client/lib/export.ts) | En attente de revue |
| S13 | Contrats partagés : types et règles transversales | [shared/api.ts](file:///C:/wrk/ResHPro/shared/api.ts), [fiche-technique.ts](file:///C:/wrk/ResHPro/shared/fiche-technique.ts) | En attente de revue |
| S14 | Exploitation : initialisation, imports, migrations ponctuelles, données de démonstration | [setup-auth.ts](file:///C:/wrk/ResHPro/scripts/setup-auth.ts), [clear-db.js](file:///C:/wrk/ResHPro/scripts/clear-db.js), [oka-lodge-export.json](file:///C:/wrk/ResHPro/oka-lodge-export.json) | En attente de revue |
| S15 | Build, dépendances et déploiement : Vite, Node, Netlify, Vercel, CI/CD | [package.json](file:///C:/wrk/ResHPro/package.json), [tsconfig.json](file:///C:/wrk/ResHPro/tsconfig.json), [vite.config.ts](file:///C:/wrk/ResHPro/vite.config.ts), [netlify.toml](file:///C:/wrk/ResHPro/netlify.toml), [vercel.json](file:///C:/wrk/ResHPro/vercel.json) | En attente de revue |
| S16 | Vérification : tests unitaires, diagnostics et couverture | [reservations.spec.ts](file:///C:/wrk/ResHPro/client/services/firestore/reservations.spec.ts), [utils.spec.ts](file:///C:/wrk/ResHPro/client/lib/utils.spec.ts), [test-firebase-connection.js](file:///C:/wrk/ResHPro/test-firebase-connection.js) | En attente de revue |

**Contexte observé :** application de gestion hôtelière/restauration multi-tenant, React/TypeScript, Express et Firebase/Firestore. Contraintes réglementaires, volumétrie, configuration cloud réellement déployée et objectifs de disponibilité : **[Inconnue]**.

Je passe à la revue détaillée ; les scripts susceptibles d’écrire dans Firebase ne seront pas exécutés.


Deux failles critiques apparaissent déjà dans le code : un administrateur de tenant peut franchir le contrôle « super-admin », et la gestion des comptes ne vérifie pas l’appartenance du compte cible au tenant ; je vérifie ces chemins avec des objets simulés, sans contacter Firebase.


Les simulations confirment les deux failles ; la politique Vite autorise aussi la lecture de [service-account.json:5](file:///C:/wrk/ResHPro/service-account.json#L5), qui contient une clé privée, si le serveur de développement est accessible — aucune clé n’a été affichée ni requête réseau effectuée.


La revue métier révèle aussi des incohérences reproductibles en mémoire : une facture peut être associée au mauvais dossier et « Valider & Encaisser » peut laisser une proforma hors des recettes officielles ; le typage actuel passe, mais cela ne garantit donc pas l’intégrité métier.


Les revues sont terminées et les constats majeurs ont été recoupés ; le rapport distinguera les défauts du code des éléments non vérifiés, notamment le cloud déployé, les parcours navigateur et le sous-dépôt local vide.


# Audit technique de ResHPro

**Périmètre : état actuel du dépôt, modifications locales comprises.**  
**Mode : lecture seule. Aucun fichier modifié, aucun accès à Firebase, aucun script de maintenance exécuté.**

Les vulnérabilités décrites concernent le code présent. Leur présence dans l’environnement réellement déployé reste **[Inconnue]**.

## 1. Résumé exécutif — Vue CTO

### Verdict

**Note globale : 3/10.**

Cette note est un jugement d’architecture privilégiant la sécurité et l’intégrité des données, pas un score produit automatiquement.

L’application possède une organisation métier identifiable et quelques protections pertinentes. Mais plusieurs garanties essentielles — autorisations, isolation des caches, unicité des opérations comptables, conservation des tarifs et cohérence de la paie — reposent sur des contrôles client incomplets ou contradictoires.

**Je déconseille une mise en production de cet état sans traitement préalable des constats critiques.**

### Les trois risques immédiats majeurs

1. **Compromission inter-tenant des comptes.** Un administrateur d’établissement peut modifier, réaffecter ou supprimer un compte appartenant à un autre établissement : l’appartenance du compte cible n’est pas vérifiée.
2. **Autorisations excessives.** Le middleware super-admin accepte de simples administrateurs ; les règles Firestore donnent à tout utilisateur d’un tenant des droits sur toutes ses collections, y compris les configurations.
3. **Exposition possible de la clé privée de service.** Le fichier local contenant cette clé est autorisé par la politique de fichiers Vite, alors que le serveur écoute sur toutes les interfaces. L’accessibilité réseau effective est **[Inconnue]**.

### Les trois forces principales

- **Découpage initial cohérent** entre client, serveur, contrats partagés et services par domaine ; aucun cycle d’import statique d’exécution détecté après effacement des types.
- **Compteurs de facturation transactionnels et séparés** pour documents officiels et proformas : [client/services/firestore/factures.ts:32](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L32).
- **Socle réutilisable pour les intervalles hôteliers**, avec exclusion du jour de départ et tests des séjours discontinus : [client/services/firestore/reservations.ts:84](file:///C:/wrk/ResHPro/client/services/firestore/reservations.ts#L84).

### Tableau de bord de simplicité — GQM

Échelle : **0 = violé ; 1 = faible ; 2 = satisfaisant ; 3 = fort**.

| Principe | Question d’évaluation | Mesure ou preuve | Score |
|---|---|---|---:|
| Responsabilité unique — SRP | Une unité change-t-elle pour une seule raison métier ? | Le composant `Financier` couvre 3 132 lignes et combine édition, règles comptables, rapprochements, calculs et impression. | **1/3** |
| Profondeur des modules | Une API simple cache-t-elle les invariants difficiles ? | Les services exposent surtout des mutations CRUD ; les appelants doivent encore garantir montants, transitions et cohérence des références. | **1/3** |
| Propriété unique de la connaissance | Une règle métier a-t-elle une seule définition effective ? | Conversion de proforma par plusieurs chemins ; heures supplémentaires recalculées différemment à l’impression ; rapprochements de séjours divergents. | **0/3** |
| Prévention des états invalides | Les contrats empêchent-ils les combinaisons impossibles ? | Facture officielle reconvertible en proforma, avances en attente déduites, rôles libres et nombreuses propriétés optionnelles. | **0/3** |

### Mesures obtenues

| Mesure | Résultat |
|---|---:|
| Fichiers suivis ou non ignorés inventoriés | **192** |
| Sources JS/TS analysées syntaxiquement | **154** |
| Lignes comptées, commentaires et lignes vides inclus | **41 264** |
| Lignes du client | **36 274** |
| Occurrences explicites du type `any` | **276** |
| Assertions de type | **278** |
| Corps de fonctions détectés | **2 539** |
| Diagnostics TypeScript avec la configuration actuelle | **0**, sur 130 fichiers |
| Diagnostics en activant les contrôles stricts en mémoire | **11** |
| Diagnostics avec les contrôles de déclarations inutilisées | **207** |
| Fichiers de tests unitaires identifiés | **2**, contenant **15 cas** |
| Cycles d’import statique d’exécution détectés | **0** |

Les vérifications TypeScript ont été réalisées **sans émission de fichiers**, sans changer la configuration.

Les trois fonctions présentant les plus grands indices de branchement mesurés sont 

| Fonction | Localisation | Lignes | Indice |
|---|---|---:|---:|
| `Financier` | [client/pages/Financier.tsx:167](file:///C:/wrk/ResHPro/client/pages/Financier.tsx#L167) | 3 132 | 149 |
| `printFacturePro` | [client/lib/export.ts:142](file:///C:/wrk/ResHPro/client/lib/export.ts#L142) | 629 | 88 |
| `generateHebergementInvoice` | [client/services/firestore/reservations.ts:202](file:///C:/wrk/ResHPro/client/services/firestore/reservations.ts#L202) | 370 | 78 |

**Méthode :** indice syntaxique = 1 + branchements, boucles, `catch`, ternaires et opérateurs logiques, hors fonctions imbriquées. Il s’agit d’un indicateur de complexité, **pas d’une mesure certifiée de McCabe** ; le JSX contribue au résultat.

### Contrat de couverture — état final

La cartographie initiale a été publiée avant la revue détaillée. Voici sa clôture.

| ID | Frontière de responsabilité et fichiers représentatifs | Couverture finale |
|---|---|---|
| S01 | Démarrage, routes, navigation, thème, composants — [client/App.tsx](file:///C:/wrk/ResHPro/client/App.tsx), [client/layout/AppLayout.tsx](file:///C:/wrk/ResHPro/client/layout/AppLayout.tsx) | Pages ciblées revues ; bibliothèque UI générique partiellement revue |
| S02 | Session, rôles, guards — [client/contexts/AuthContext.tsx](file:///C:/wrk/ResHPro/client/contexts/AuthContext.tsx), [client/hooks/useRBAC.ts](file:///C:/wrk/ResHPro/client/hooks/useRBAC.ts) | Revue statique approfondie |
| S03 | Tenants, modules, abonnements — [shared/tenant.ts](file:///C:/wrk/ResHPro/shared/tenant.ts), [client/services/firestore/superadmin.ts](file:///C:/wrk/ResHPro/client/services/firestore/superadmin.ts) | Revue statique approfondie |
| S04 | Connexion, persistance, règles — [client/services/firebase.ts](file:///C:/wrk/ResHPro/client/services/firebase.ts), [firestore.rules](file:///C:/wrk/ResHPro/firestore.rules) | Code revu ; déploiement des règles et index effectifs inconnus |
| S05 | Express, comptes et administration — [server/index.ts](file:///C:/wrk/ResHPro/server/index.ts), [server/routes/users.ts](file:///C:/wrk/ResHPro/server/routes/users.ts) | Ensemble du backend local revu |
| S06 | Chambres, séjours, disponibilité, tarifs — [client/pages/hebergement/GestionChambres.tsx](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx), [shared/hotelDates.ts](file:///C:/wrk/ResHPro/shared/hotelDates.ts) | F

# Audit technique — ResHPro

**Périmètre : état actuel du dépôt, modifications locales comprises.**  
**Mode : lecture seule. Aucun fichier modifié, aucun accès à Firebase, aucune clé divulguée.**

---

## 1. Résumé exécutif — Vue CTO

### Verdict : **3/10**

L’application dispose d’une organisation métier identifiable et de plusieurs protections utiles, mais **les frontières d’autorisation et les garanties d’intégrité sont insuffisantes pour considérer cet état du code comme sécurisé**.

Les problèmes majeurs ne sont pas stylistiques : ils concernent la gestion des comptes entre établissements, les droits Firestore, la conservation des factures, les mouvements de stock, les réservations et la paie.

Cette note est un **jugement d’audit privilégiant sécurité et intégrité**, pas le résultat d’un outil de notation automatique.

### Top 3 des risques immédiats

1. **Actions inter-tenants non autorisées** : les API de comptes vérifient le tenant demandé, mais pas celui du compte cible ; le garde super-admin accepte également un simple administrateur.
2. **Droits Firestore excessifs** : tout membre authentifié d’un tenant peut lire et modifier ses collections, notamment RH, factures, utilisateurs et configuration.
3. **Clé privée accessible selon la configuration du serveur de développement** : le fichier local du compte de service est autorisé par la politique de fichiers Vite. Son exposition réseau effective et sa validité restent **[Inconnue]**.

L’intégrité financière constitue le risque opérationnel suivant : conversions documentaires incohérentes, rapprochements entre mauvais dossiers et opérations non atomiques.

### Top 3 des forces

- **Organisation par domaines et séparation client/serveur/shared** ; aucun cycle entre imports statiques d’exécution détecté dans les 127 modules analysés.
- **Compteurs de factures transactionnels**, distincts des proformas : [client/services/firestore/factures.ts:32](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L32).
- **Socle explicite pour les intervalles hôteliers**, avec départ exclusif et tests de séjours discontinus : [client/services/firestore/reservations.ts:84](file:///C:/wrk/ResHPro/client/services/firestore/reservations.ts#L84).

### Tableau de simplicité — GQM

Objectif : réduire le nombre d’endroits à comprendre ou modifier pour appliquer correctement une règle métier.

| Principe | Question évaluée | Preuves et mesure | Score /3 |
|---|---|---|---:|
| Responsabilité unique | Un module concentre-t-il une responsabilité cohérente ? | Domaines séparés, mais `Financier` couvre **3 132 lignes** et mélange édition, calculs, transitions, rapprochements et restitution. | **1** |
| Profondeur des modules | Une API simple masque-t-elle réellement la complexité ? | Les hooks simplifient les appels, mais exposent souvent des mises à jour génériques sans garantir les invariants métier. | **1** |
| Propriété unique de la connaissance | Une règle possède-t-elle une seule définition effective ? | Conversion des proformas, rapprochement des séjours, dates et calculs de paie divergent selon les chemins. | **0** |
| Prévention des états invalides | Les types et frontières empêchent-ils les combinaisons incohérentes ? | Types permissifs, absence de validation runtime structurée, états librement modifiables, champs métier contradictoires. | **0** |

### Mesures réalisées

| Mesure | Résultat |
|---|---:|
| Fichiers suivis ou non ignorés inventoriés | **192** |
| Fichiers JS/TS analysés syntaxiquement | **154** |
| Lignes comptées, commentaires et lignes vides inclus | **41 264** |
| Lignes dans le frontend | **36 274** |
| Occurrences explicites du type `any` | **276** |
| Assertions de type | **278** |
| Vérification TypeScript actuelle, sans émission | **0 diagnostic** |
| Vérification avec typage strict renforcé, en mémoire | **11 diagnostics** |
| Vérification des déclarations inutilisées, séparément | **207 diagnostics** |
| Fichiers Vitest identifiés | **2**, contenant **15 tests déclarés** |
| Fichiers client hors du graphe d’imports de l’application | **57**, dont **49 composants UI** |

Les tailles les plus importantes sont celles de [client/pages/hebergement/GestionChambres.tsx](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx), **3 567 lignes**, et [client/pages/Financier.tsx](file:///C:/wrk/ResHPro/client/pages/Financier.tsx), **3 299 lignes**.

L’indice de branchement mesuré atteint **149** pour `Financier`, **88** pour `printFacturePro` et **78** pour `generateHebergementInvoice`. C’est un indicateur syntaxique — conditions, boucles, alternatives et opérateurs conditionnels, hors fonctions imbriquées — **pas une mesure certifiée de complexité cyclomatique**.

### Vérifications comportementales réalisées sans réseau ni écriture

Les fonctions ont été chargées en mémoire, avec dépendances simulées lorsque nécessaire.

| Vérification | Résultat observé |
|---|---|
| Garde super-admin avec `role=admin`, `superAdmin=false` | **Accès accordé** |
| Garde super-admin avec rôle serveur et email contenant le motif spécial | **Accès accordé** |
| API de comptes : administrateur A, compte cible appartenant à B | Les opérations simulées **modifient, réaffectent ou suppriment le compte B** |
| Cache `["users"]` réutilisé pour un autre tenant | Les données précédentes sont retournées avant la nouvelle lecture |
| Facture du dossier A et séjour homonyme du dossier B | `hasDefinitiveInvoice(B)` retourne **true** |
| Document converti en facture mais conservant un numéro `PRO-…` | Toujours exclu des factures officielles |
| Export HTML / CSV | Balisage conservé comme HTML ; formule `=1+1` non neutralisée |
| Colonne du 10 à minuit sur un poste UTC+4 | Convertie en date hôtelière du **9** |
| Occupation journalière contre occupation horaire du jour d’arrivée | **Occupée** en journalier, **libre** pour le créneau horaire testé |
| Grâce d’abonnement annoncée de cinq jours | Blocage observé seulement à **J+7** |

### Couverture et confiance

**Indice de confiance : Moyen.**

Les services métier, le backend et les principales pages ont été lus intégralement par segments. Les constats critiques ont été recoupés. En revanche, **je ne prétends pas avoir validé 100 % du code et de son fonctionnement réel**.

| ID | Frontière examinée et fichiers représentatifs | Couverture finale |
|---|---|---|
| S01 | Démarrage, routes, navigation, UI — [client/App.tsx](file:///C:/wrk/ResHPro/client/App.tsx), [client/layout/AppLayout.tsx](file:///C:/wrk/ResHPro/client/layout/AppLayout.tsx) | Principaux fichiers lus ; bibliothèque UI partielle |
| S02 | Session et permissions frontend — [client/contexts/AuthContext.tsx](file:///C:/wrk/ResHPro/client/contexts/AuthContext.tsx), [client/hooks/useRBAC.ts](file:///C:/wrk/ResHPro/client/hooks/useRBAC.ts) | Revue statique approfondie |
| S03 | Configuration tenant et abonnements — [client/contexts/TenantContext.tsx](file:///C:/wrk/ResHPro/client/contexts/TenantContext.tsx), [shared/tenant.ts](file:///C:/wrk/ResHPro/shared/tenant.ts) | Revue statique approfondie |
| S04 | Connexion et règles Firestore — [client/services/firestore/utils.ts](file:///C:/wrk/ResHPro/client/services/firestore/utils.ts), [firestore.rules](file:///C:/wrk/ResHPro/firestore.rules) | Code local revu ; déploiement non vérifié |
| S05 | API Express et comptes — [server/middleware/auth.ts](file:///C:/wrk/ResHPro/server/middleware/auth.ts), [server/routes/users.ts](file:///C:/wrk/ResHPro/server/routes/users.ts) | Fichiers lus et contrôles simulés |
| S06 | Chambres, disponibilités, tarifs, dates — [client/pages/hebergement/Tarifs.tsx](file:///C:/wrk/ResHPro/client/pages/hebergement/Tarifs.tsx), [shared/hotelDates.ts](file:///C:/wrk/ResHPro/shared/hotelDates.ts) | Cibles lues intégralement |
| S07 | Identité et historique clients — [client/services/firestore/clients.ts](file:///C:/wrk/ResHPro/client/services/firestore/clients.ts) | Cibles lues intégralement |
| S08 | Restaurant, commandes, événements — [client/pages/restaurant/Plan.tsx](file:///C:/wrk/ResHPro/client/pages/restaurant/Plan.tsx), [client/services/firestore/evenements.ts](file:///C:/wrk/ResHPro/client/services/firestore/evenements.ts) | Cibles lues intégralement |
| S09 | Stocks, recettes et écarts — [client/services/firestore/stock.ts](file:///C:/wrk/ResHPro/client/services/firestore/stock.ts), [client/pages/restaurant/FichesTechniques.tsx](file:///C:/wrk/ResHPro/client/pages/restaurant/FichesTechniques.tsx) | Cibles lues intégralement |
| S10 | Facturation, règlements et rapports — [client/services/firestore/factures.ts](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts), [client/pages/financier/RapportsFinanciers.tsx](file:///C:/wrk/ResHPro/client/pages/financier/RapportsFinanciers.tsx) | Cibles lues intégralement |
| S11 | Employés, planning, présence et paie — [client/services/firestore/rh.ts](file:///C:/wrk/ResHPro/client/services/firestore/rh.ts) | Service et pages lus intégralement |
| S12 | Tableaux de bord et exports — [client/pages/Dashboard.tsx](file:///C:/wrk/ResHPro/client/pages/Dashboard.tsx), [client/lib/export.ts](file:///C:/wrk/ResHPro/client/lib/export.ts) | Cibles lues intégralement |
| S13 | Modèles et règles partagées — [shared/api.ts](file:///C:/wrk/ResHPro/shared/api.ts) | Revue statique approfondie |
| S14 | Provisionnement, maintenance et diagnostics — [scripts/setup-auth.ts](file:///C:/wrk/ResHPro/scripts/setup-auth.ts), [scripts/clear-db.js](file:///C:/wrk/ResHPro/scripts/clear-db.js) | Scripts courts lus ; fixtures des deux gros seeds partiellement examinées |
| S15 | Dépendances, build et déploiement — [package.json](file:///C:/wrk/ResHPro/package.json), [vite.config.ts](file:///C:/wrk/ResHPro/vite.config.ts), [netlify.toml](file:///C:/wrk/ResHPro/netlify.toml) | Configurations locales examinées |
| S16 | Tests et vérifications — [client/services/firestore/reservations.spec.ts](file:///C:/wrk/ResHPro/client/services/firestore/reservations.spec.ts), [client/lib/utils.spec.ts](file:///C:/wrk/ResHPro/client/lib/utils.spec.ts) | Tests lus ; suite Vitest non exécutée |
| S17 | Sous-dépôt référencé par Git — [nas-backend-0](file:///C:/wrk/ResHPro/nas-backend-0) | Répertoire vide ; contenu **[Inconnue]** |

**Non vérifiés :** déploiement des règles, IAM Firebase, index réellement présents, sauvegardes/restauration, volumétrie, latences, CSP et en-têtes de production, versions effectivement déployées, vulnérabilités connues des dépendances et conformité fiscale/réglementaire.

Aucun navigateur, build, émulateur ou test contre un service réel n’a été lancé.

---

## 2. Scénarios de changement et amplification

Les décomptes suivants sont des **bornes de propagation identifiées**, pas des estimations de charge garanties.

| Évolution réelle | Fichiers/modules impactés | Amplification et cause |
|---|---|---|
| **Introduire des tarifs saisonniers**, avec un séjour traversant deux périodes | **Au moins 9 fichiers identifiés** : modèles, dates, tarifs, chambres, édition des réservations, calendrier, génération des prestations, historique clients et tests | **Forte.** Le prix et les dates sont recalculés ou reconstruits dans plusieurs couches. Le tarif historique n’est pas systématiquement conservé. |
| **Ajouter paiements fractionnés et remboursements traçables** | **Au moins 7 fichiers existants** : modèles, service factures, service réservations, page finance, rapports, Dashboard, exports ; plus persistance des mouvements et tests | **Forte.** La trésorerie est actuellement déduite des statuts de documents et d’un acompte unique, et non d’événements de paiement autonomes. |
| **Permettre la bascule entre établissements dans une même session** | **Au moins 15 fichiers existants** : les 12 services métier à cache tenanté, le point d’entrée, le contexte Auth et le contexte Tenant ; plus tests | **Forte et transversale.** Le tenant influence les requêtes, mais pas leurs clés de cache ; session et configuration doivent aussi être réinitialisées correctement. |

**Conclusion architecturale :** le découpage en dossiers existe, mais plusieurs règles transversales n’ont pas de propriétaire unique. Changer de framework ne corrigerait pas ce problème.

---

## 3. Registre des faiblesses

Les propositions sont des corrections minimales de direction, **non appliquées**. Les scénarios décrivent ce que permet le code, pas des incidents constatés en production.

### 3.1 Critiques

| ID | Localisation exacte | Problème | Risque / impact | Actuel → proposé minimal |
|---|---|---|---|---|
| **C01** | [server/routes/users.ts:18](file:///C:/wrk/ResHPro/server/routes/users.ts#L18), [35](file:///C:/wrk/ResHPro/server/routes/users.ts#L35), [92](file:///C:/wrk/ResHPro/server/routes/users.ts#L92), [186](file:///C:/wrk/ResHPro/server/routes/users.ts#L186) | L’appartenance du **compte cible** n’est pas vérifiée. En création, un email existant déclenche une réinitialisation du mot de passe et des claims. | Un administrateur A peut affecter un compte B par email ou UID. Les trois chemins ont été confirmés avec un SDK simulé. | Comparaison du tenant fourni uniquement → charger le compte cible, vérifier son tenant réel avant toute mutation ; refuser le conflit d’email plutôt que récupérer le compte. |
| **C02** | [server/middleware/auth.ts:39](file:///C:/wrk/ResHPro/server/middleware/auth.ts#L39), [server/routes/superadmin.ts:11](file:///C:/wrk/ResHPro/server/routes/superadmin.ts#L11) | `superAdmin || role === "admin" || email.includes(...)`. | Un administrateur ordinaire peut modifier abonnements, modules et suspension d’autres tenants. Le motif d’email constitue un deuxième accès indu. | Alternatives permissives → **`req.user.superAdmin === true` uniquement**, avec refus par défaut. |
| **C03** | [firestore.rules:5](file:///C:/wrk/ResHPro/firestore.rules#L5), [12](file:///C:/wrk/ResHPro/firestore.rules#L12), [19](file:///C:/wrk/ResHPro/firestore.rules#L19) | Le match générique autorise toute lecture/écriture dans le tenant. Les règles Firestore correspondantes s’additionnent par **OU**. | Les restrictions particulières sur `config` et `publicConfig` sont contournées par le match générique. Un membre peut modifier profils, factures, compteurs ou données RH de son tenant. | Catch-all permissif → autorisations explicites par collection, opération, rôle et champs modifiables ; supprimer le chevauchement permissif. |
| **C04** | [vite.config.ts:9](file:///C:/wrk/ResHPro/vite.config.ts#L9), [13](file:///C:/wrk/ResHPro/vite.config.ts#L13), [service-account.json:5](file:///C:/wrk/ResHPro/service-account.json#L5) | Une clé privée existe à la racine autorisée ; son fichier n’est pas interdit par Vite. Écoute configurée sur `::`. | **Critique si le serveur de développement est joignable et la clé valide.** La fonction interne Vite confirme l’autorisation de lecture. Le fait que Git ignore le fichier ne le protège pas du serveur. | Secret sous racine servie → secret hors racine/identité d’exécution, interdiction explicite et écoute locale ; rotation si une exposition est plausible. |

**Précision :** C03 concerne les droits *à l’intérieur* d’un tenant ; C01 et C02 permettent des actions *entre* tenants. Les règles réellement déployées restent **[Inconnue]**.

### 3.2 Élevées

| ID | Localisation exacte | Problème | Risque / impact | Actuel → proposé minimal |
|---|---|---|---|---|
| **E01** | [client/lib/export.ts:116](file:///C:/wrk/ResHPro/client/lib/export.ts#L116), [130](file:///C:/wrk/ResHPro/client/lib/export.ts#L130), [1165](file:///C:/wrk/ResHPro/client/lib/export.ts#L1165) | Données métier interpolées directement dans le HTML d’impression. | Injection HTML persistante, falsification de documents et XSS selon la CSP effective. Les champs clients, factures, employés et planning sont concernés. | Chaînes brutes dans `document.write` → encodage contextuel ou nœuds textuels ; validation des URL d’images. |
| **E02** | [client/services/firestore/utilisateurs.ts:24](file:///C:/wrk/ResHPro/client/services/firestore/utilisateurs.ts#L24), [client/services/firestore/rh.ts:22](file:///C:/wrk/ResHPro/client/services/firestore/rh.ts#L22), [client/contexts/AuthContext.tsx:114](file:///C:/wrk/ResHPro/client/contexts/AuthContext.tsx#L114) | Clés React Query sans tenant ; cache global non purgé à la déconnexion. | Réapparition de données du tenant ou compte précédent, dont salaires et coordonnées personnelles. Le comportement du cache a été reproduit. | `["users"]`, `["factures"]`… → clés incluant le tenant et, si nécessaire, le périmètre utilisateur ; annulation/purge lors des transitions d’identité. |
| **E03** | [server/routes/users.ts:111](file:///C:/wrk/ResHPro/server/routes/users.ts#L111), [155](file:///C:/wrk/ResHPro/server/routes/users.ts#L155), [client/services/firestore/utilisateurs.ts:135](file:///C:/wrk/ResHPro/client/services/firestore/utilisateurs.ts#L135), [169](file:///C:/wrk/ResHPro/client/services/firestore/utilisateurs.ts#L169) | Statut Firestore non relié à la désactivation Auth ; erreurs API remplacées par des écritures directes. | Suspension non effective ; profil affiché modifié/supprimé alors que le compte Auth reste actif. Un refus API peut être masqué. | Repli silencieux → propager l’échec ; gérer explicitement désactivation et révocation ; distinguer profil et identité Auth. |
| **E04** | [client/pages/Admin.tsx:201](file:///C:/wrk/ResHPro/client/pages/Admin.tsx#L201), [360](file:///C:/wrk/ResHPro/client/pages/Admin.tsx#L360) | Permissions modifiables uniquement dans l’état React ; utilisateurs reconstruits avec `statut: "Actif"`. | Faux sentiment de retrait d’accès ; statut source écrasable lors d’une simple édition. Cela ne prouve pas une réactivation Auth. | Permissions simulées et statut inventé → affichage fidèle et lecture seule tant que la politique effective n’est pas persistée/appliquée. |
| **E05** | [scripts/setup-auth.ts:31](file:///C:/wrk/ResHPro/scripts/setup-auth.ts#L31), [66](file:///C:/wrk/ResHPro/scripts/setup-auth.ts#L66), [scripts/setup-demo-user.ts:32](file:///C:/wrk/ResHPro/scripts/setup-demo-user.ts#L32) | Mots de passe littéraux, réutilisés, journalisés et parfois réappliqués aux comptes existants. | Compromission des comptes provisionnés avec ces valeurs ; retour involontaire à un ancien secret. Validité actuelle **[Inconnue]**. | Secrets fixes → invitation/réinitialisation à usage unique, aucun mot de passe dans les logs, rotation des comptes concernés si utilisés. |
| **E06** | [scripts/clear-db.js:35](file:///C:/wrk/ResHPro/scripts/clear-db.js#L35), [43](file:///C:/wrk/ResHPro/scripts/clear-db.js#L43), [scripts/setup-tenant.ts:59](file:///C:/wrk/ResHPro/scripts/setup-tenant.ts#L59) | Purge RTDB de branches racine sans garde tenant/projet ; sortie réussie malgré erreurs. Provisionnement par remplacement intégral. | Effacement hors périmètre ou configurations écrasées à la relance. Il s’agit de scripts d’exploitation, pas d’une action exécutée pendant l’audit. | Exécution immédiate → simulation par défaut, projet cible explicite, préconditions, confirmation et échec non nul. |
| **E07** | [scripts/sync-auth-users.ts:23](file:///C:/wrk/ResHPro/scripts/sync-auth-users.ts#L23), [30](file:///C:/wrk/ResHPro/scripts/sync-auth-users.ts#L30) | Recherche globale par email puis remplacement des claims ; rôle absent remplacé par `direction`. | Réaffectation d’un compte au dernier tenant parcouru et attribution implicite de privilèges. | Réécriture automatique → arrêt sur conflit de tenant ou rôle absent ; migration explicite et contrôlée. |
| **E08** | [client/pages/Financier.tsx:2122](file:///C:/wrk/ResHPro/client/pages/Financier.tsx#L2122), [2187](file:///C:/wrk/ResHPro/client/pages/Financier.tsx#L2187), [client/services/firestore/factures.ts:281](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L281) | Transitions documentaires génériques contournant conversion et conservation. | « Valider & Encaisser » conserve le numéro proforma, donc le document reste exclu des recettes officielles. Une facture non réglée peut devenir proforma puis être supprimée. | Modification libre du type → transitions dédiées ; identité officielle irréversible ; conservation des annulations/corrections. |
| **E09** | [shared/api.ts:388](file:///C:/wrk/ResHPro/shared/api.ts#L388), [403](file:///C:/wrk/ResHPro/shared/api.ts#L403) | Rapprochement possible par `stayIds` sans imposer l’appartenance au dossier. | Des identifiants locaux tels que `stay_1` relient des dossiers indépendants. Dossiers masqués dans « À facturer » ou mauvaise proforma proposée. Reproduit en mémoire. | Correspondance de séjour seule → vérifier d’abord la réservation propriétaire, puis le séjour. |
| **E10** | [client/services/firestore/factures.ts:192](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L192), [230](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L230), [305](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L305) | Seul le compteur est transactionnel ; numéro, stock et facture sont modifiés séparément. | Doubles conversions, doubles restitutions de stock, effets partiels et numéros consommés sans document lors d’échecs/concurrence. | Séquence d’écritures → transition conditionnelle atomique, clé d’idempotence et effets réconciliables. |
| **E11** | [client/pages/Financier.tsx:739](file:///C:/wrk/ResHPro/client/pages/Financier.tsx#L739), [client/services/firestore/factures.ts:129](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L129) | L’édition reconstruit les lignes sans leurs identifiants métier ; la restitution utilise les recettes courantes. | Une modification de note peut supprimer `menuItemId`, substitutions et liens aux séjours. Une annulation peut ne rien restituer ou restituer une recette différente de celle consommée. | Reconstruction destructive/recalcul courant → préserver les métadonnées et conserver les mouvements ou consommations historiques. |
| **E12** | [client/pages/Financier.tsx:741](file:///C:/wrk/ResHPro/client/pages/Financier.tsx#L741), [749](file:///C:/wrk/ResHPro/client/pages/Financier.tsx#L749), [client/services/firestore/factures.ts:93](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L93) | Coercitions numériques divergentes et absence de bornes métier. | Quantité zéro sauvegardée comme un ; acompte/prix négatifs ; substitution négative augmentant le stock. Total et lignes peuvent diverger. | `Number(x || valeur)` → validation de nombres finis et bornés ; calcul unique du payload final ; contrôle avant tout effet de stock. |
| **E13** | [client/pages/financier/RapportsFinanciers.tsx:177](file:///C:/wrk/ResHPro/client/pages/financier/RapportsFinanciers.tsx#L177), [client/pages/Financier.tsx:2217](file:///C:/wrk/ResHPro/client/pages/Financier.tsx#L2217) | Trésorerie déduite du statut documentaire, sans mouvements autonomes. | Un acompte proforma disparaît des entrées, puis apparaît à la conversion sans nouveau paiement ; annulation effaçant l’entrée sans remboursement. Paiement possible sans date renseignée par ce chemin. | Statut + acompte → paiements/remboursements datés, distincts du cycle documentaire. |
| **E14** | [client/services/firestore/rh.ts:464](file:///C:/wrk/ResHPro/client/services/firestore/rh.ts#L464), [622](file:///C:/wrk/ResHPro/client/services/firestore/rh.ts#L622), [429](file:///C:/wrk/ResHPro/client/services/firestore/rh.ts#L429) | Génération de paie et déduction des avances non atomiques ; suppression isolée du bulletin. | Doublons par concurrence ; avance marquée déduite sans cycle cohérent ; suppression/régénération perdant les déductions. | IDs automatiques et écritures séparées → identité employé/période stable, transaction et rattachement explicite des avances. |
| **E15** | [client/services/firestore/rh.ts:505](file:///C:/wrk/ResHPro/client/services/firestore/rh.ts#L505), [client/pages/rh/components/AvancesView.tsx:101](file:///C:/wrk/ResHPro/client/pages/rh/components/AvancesView.tsx#L101) | Les avances `en_attente` sont déduites ; montants négatifs acceptés par les contrôles client. | Réduction du net avant approbation ou augmentation du net par une avance négative. | Statuts larges et test truthy → avances approuvées uniquement ; montant fini strictement positif. |
| **E16** | [client/services/firestore/rh.ts:498](file:///C:/wrk/ResHPro/client/services/firestore/rh.ts#L498), [client/lib/export.ts:1210](file:///C:/wrk/ResHPro/client/lib/export.ts#L1210) | L’impression recalcule les heures supplémentaires avec un autre taux et d’autres arrondis. | Exemple : base 173 330 Ar, taux personnalisé 2 000 Ar, dix heures supplémentaires → **26 000 Ar calculés, 13 000 Ar détaillés à l’impression**. | Recalcul dans le template → réutiliser les taux et montants détaillés enregistrés. |
| **E17** | [client/pages/rh/components/PaieView.tsx:68](file:///C:/wrk/ResHPro/client/pages/rh/components/PaieView.tsx#L68), [107](file:///C:/wrk/ResHPro/client/pages/rh/components/PaieView.tsx#L107) | Sources non chargées/en erreur remplacées par `[]`, puis utilisées pour générer la paie. | Bulletin produit sans avances ou pointages ; la relance ignore ensuite ce bulletin existant. | Tableaux vides ambigus → attendre la disponibilité réussie de toutes les sources du mois avant génération. |
| **E18** | [client/pages/rh/components/PointagesView.tsx:122](file:///C:/wrk/ResHPro/client/pages/rh/components/PointagesView.tsx#L122), [219](file:///C:/wrk/ResHPro/client/pages/rh/components/PointagesView.tsx#L219) | Brouillons indexés uniquement par employé, puis sauvegardés avec la date courante de navigation. | Une saisie de J peut être enregistrée sur J+1 après navigation. | Clé employé seule → clé date/employé et traitement explicite des modifications non enregistrées. |
| **E19** | [client/pages/hebergement/GestionChambres.tsx:2196](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L2196), [2237](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L2237), [2343](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L2343) | Dépendance recréée à chaque rendu, suivie d’un effet modifiant systématiquement un état. | Boucle de rendus dans l’édition et réinitialisation permanente de la sélection des séjours à facturer. Mécanisme établi statiquement, non testé au navigateur. | `Object.entries` instable → mémorisation sur la map ; mise à jour de sélection seulement si les identifiants changent. |
| **E20** | [client/pages/hebergement/GestionChambres.tsx:1220](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L1220), [client/services/firestore/reservations.ts:604](file:///C:/wrk/ResHPro/client/services/firestore/reservations.ts#L604) | Disponibilité contrôlée au clic, sans garantie atomique à l’écriture. | Deux postes peuvent réserver la même nuit ; certaines extensions de sélection peuvent aussi créer des segments internes qui se chevauchent. | Contrôle UI → validation finale commune et réservation atomique des ressources/nuitées. |
| **E21** | [client/components/RoomCalendar.tsx:140](file:///C:/wrk/ResHPro/client/components/RoomCalendar.tsx#L140), [shared/hotelDates.ts:19](file:///C:/wrk/ResHPro/shared/hotelDates.ts#L19), [client/services/firestore/reservations.ts:92](file:///C:/wrk/ResHPro/client/services/firestore/reservations.ts#L92) | Mélange de dates civiles, instants locaux et granularité horaire. | Sélection décalée sur certains fuseaux ; cellules horaires du jour d’arrivée considérées libres. Les deux cas ont été reproduits. | `Date` polyvalente → YMD pour les nuits ; instants explicites pour les heures ; prédicats distincts. |
| **E22** | [client/pages/hebergement/GestionChambres.tsx:2216](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L2216), [2293](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L2293) | L’édition remplace prix, pack et statut individuel par leurs valeurs courantes/globales. | Une modification sans rapport avec le prix réévalue le séjour ; un séjour annulé peut redevenir confirmé. | Reconstruction depuis le catalogue → conserver les valeurs historiques par ID ; réévaluation uniquement explicite. |
| **E23** | [client/services/firestore/clients.ts:34](file:///C:/wrk/ResHPro/client/services/firestore/clients.ts#L34), [client/pages/hebergement/Clients.tsx:205](file:///C:/wrk/ResHPro/client/pages/hebergement/Clients.tsx#L205), [client/pages/hebergement/GestionChambres.tsx:1448](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L1448) | Le nom sert de critère d’identité ou de fusion automatique. | Homonymes confondus ; téléphone et historique d’une personne potentiellement rattachés à une autre. | Réutilisation automatique → suggestion de correspondances avec sélection explicite ; homonymes autorisés. |
| **E24** | [client/services/firestore/chambres.ts:65](file:///C:/wrk/ResHPro/client/services/firestore/chambres.ts#L65), [client/services/firestore/stock.ts:55](file:///C:/wrk/ResHPro/client/services/firestore/stock.ts#L55), [client/services/firestore/clients.ts:86](file:///C:/wrk/ResHPro/client/services/firestore/clients.ts#L86) | Suppression physique de ressources référencées ; contrôle client non atomique. | Chambres réservées disparues du calendrier ; recettes orphelines ; références client créées entre contrôle et suppression. | Suppression directe → archivage ou contrôle d’intégrité partagé avec les créations ; erreur explicite sur référence manquante. |
| **E25** | [client/services/firestore/stock.ts:29](file:///C:/wrk/ResHPro/client/services/firestore/stock.ts#L29), [client/services/firestore/factures.ts:106](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L106) | `stockTheorique` facultatif, non initialisé à la création, puis décrémenté par `increment`. | Stock initial réel 10, champ théorique absent, consommation 1 → théorie **−1**, pas 9. | Champ absent → initialisation métier à la création et migration transactionnelle des documents existants. |
| **E26** | [client/services/firestore/chambres.ts:93](file:///C:/wrk/ResHPro/client/services/firestore/chambres.ts#L93), [client/pages/hebergement/GestionChambres.tsx:2040](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L2040) | Une maintenance future change immédiatement le statut global de la chambre. | Blocage hors période en édition, comportement différent en création ; état global incohérent si la seconde écriture échoue. | Statut global pour indisponibilité datée → disponibilité dérivée des périodes ; fermeture indéfinie distincte. |
| **E27** | [client/App.tsx:64](file:///C:/wrk/ResHPro/client/App.tsx#L64), [firestore.rules:19](file:///C:/wrk/ResHPro/firestore.rules#L19), [server/middleware/auth.ts:16](file:///C:/wrk/ResHPro/server/middleware/auth.ts#L16) | Suspension et activation des modules principalement appliquées à l’interface. | Les chemins de données ne vérifient pas l’abonnement ni les modules ; masquer un écran ne constitue pas une restriction effective. | Garde visuel → politique d’accès faisant autorité côté règles/API, cohérente avec la politique commerciale attendue. |

### 3.3 Moyennes

| ID | Localisation exacte | Problème | Risque / impact | Actuel → proposé minimal |
|---|---|---|---|---|
| **M01** | [client/services/firestore/superadmin.ts:12](file:///C:/wrk/ResHPro/client/services/firestore/superadmin.ts#L12), [112](file:///C:/wrk/ResHPro/client/services/firestore/superadmin.ts#L112), [firestore.rules:19](file:///C:/wrk/ResHPro/firestore.rules#L19) | Aucune règle n’autorise le document racine `tenants/{id}`. | Avec ces règles, le listing des tenants et la première écriture du provisionnement échouent, même pour un super-admin. | Accès supposé autorisé → règle racine explicite réservée au super-admin, ou opérations serveur contrôlées. |
| **M02** | [server/routes/superadmin.ts:27](file:///C:/wrk/ResHPro/server/routes/superadmin.ts#L27), [65](file:///C:/wrk/ResHPro/server/routes/superadmin.ts#L65), [83](file:///C:/wrk/ResHPro/server/routes/superadmin.ts#L83) | Configurations publique/privée modifiées séparément ; bascule fondée sur `currentStatus` fourni par le client. | État partiel après panne et décision fondée sur une valeur périmée. | Deux `set` et statut client → batch/transaction et état courant lu depuis une source autoritative. |
| **M03** | [shared/tenant.ts:140](file:///C:/wrk/ResHPro/shared/tenant.ts#L140), [155](file:///C:/wrk/ResHPro/shared/tenant.ts#L155), [client/pages/superadmin/Dashboard.tsx:161](file:///C:/wrk/ResHPro/client/pages/superadmin/Dashboard.tsx#L161) | Grâce décalée d’un jour ; absence d’échéance traitée comme active ; réinitialisation durée/date incohérente. | Blocage à J+7 au lieu de J+6 pour cinq jours de grâce ; suspension sans échéance ignorée ; durée annoncée différente de la période sauvegardée. | Calculs/replis implicites → dates civiles validées, suspension prioritaire et formulaire réinitialisé de façon cohérente. |
| **M04** | [client/contexts/TenantContext.tsx:26](file:///C:/wrk/ResHPro/client/contexts/TenantContext.tsx#L26), [69](file:///C:/wrk/ResHPro/client/contexts/TenantContext.tsx#L69) | La configuration privée n’est pas rechargée à l’authentification et n’est pas systématiquement remise à zéro au changement de tenant. | Modules ou tarifs absents après connexion, configuration ancienne conservée si la nouvelle lecture échoue. | Effet dépendant seulement du tenant → chargement lié à l’identité autorisée, réinitialisation et protection contre réponses obsolètes. |
| **M05** | [client/pages/financier/RapportsFinanciers.tsx:151](file:///C:/wrk/ResHPro/client/pages/financier/RapportsFinanciers.tsx#L151), [192](file:///C:/wrk/ResHPro/client/pages/financier/RapportsFinanciers.tsx#L192), [263](file:///C:/wrk/ResHPro/client/pages/financier/RapportsFinanciers.tsx#L263) | Occupation calculée sur des intervalles inclusifs globaux ; masse salariale « du mois » issue de tout l’historique. | Départ compté comme nuit occupée, trous entre séjours remplis, taux potentiellement supérieurs à 100 %, charges trompeuses. | Enveloppe globale/historique complet → nuitées uniques par séjour et période commune explicite. |
| **M06** | [client/pages/stock/Dashboard.tsx:26](file:///C:/wrk/ResHPro/client/pages/stock/Dashboard.tsx#L26), [58](file:///C:/wrk/ResHPro/client/pages/stock/Dashboard.tsx#L58) | Écarts de stock fabriqués avec `Math.random()` ; date d’inventaire fixe affichée comme réelle. | Décisions fondées sur des pertes inexistantes et variables au remontage de l’écran. | Simulation non signalée → valeurs enregistrées ; information inconnue affichée comme telle. |
| **M07** | [client/pages/restaurant/Plan.tsx:414](file:///C:/wrk/ResHPro/client/pages/restaurant/Plan.tsx#L414), [client/services/firestore/tables.ts:36](file:///C:/wrk/ResHPro/client/services/firestore/tables.ts#L36) | Renommer une table change aussi son identifiant ; les anciennes tables sont supprimées. | Réservations détachées de leur table et disparues du planning. | ID dérivé du libellé → ID immuable ; modifier seulement le numéro/libellé. |
| **M08** | [client/services/firestore/stock.ts:70](file:///C:/wrk/ResHPro/client/services/firestore/stock.ts#L70), [client/pages/restaurant/FichesTechniques.tsx:102](file:///C:/wrk/ResHPro/client/pages/restaurant/FichesTechniques.tsx#L102) | Réécriture de tableaux depuis des copies client anciennes. | Pertes justifiées ou ingrédients écrasés par deux opérateurs concurrents. | Remplacement intégral → ajout atomique identifié ou transaction sur la version courante. |
| **M09** | [client/pages/restaurant/Stock.tsx:293](file:///C:/wrk/ResHPro/client/pages/restaurant/Stock.tsx#L293), [client/services/firestore/factures.ts:87](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L87) | Unité de stock modifiable sans migration des recettes. | Une quantité historiquement exprimée en kilogrammes devient une quantité de paquets, sans conversion. | Unité librement mutable → blocage si référencée ou conversion explicite cohérente. |
| **M10** | [client/pages/restaurant/Evenements.tsx:252](file:///C:/wrk/ResHPro/client/pages/restaurant/Evenements.tsx#L252), [637](file:///C:/wrk/ResHPro/client/pages/restaurant/Evenements.tsx#L637) | Validation des champs principaux avant leur remplacement par une séance potentiellement vide. | Événement sauvegardé sans date exploitable puis absent des listes mensuelles. | Validation intermédiaire → validation du payload final et de chacune de ses séances. |
| **M11** | [client/pages/hebergement/GestionChambres.tsx:1300](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L1300), [2265](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L2265), [client/components/DynamicSchedule.tsx:593](file:///C:/wrk/ResHPro/client/components/DynamicSchedule.tsx#L593) | Contrats asynchrones incomplets et changements uniquement locaux. | Bouton de création bloqué après échec ; poursuite après création client ratée ; arrivée/départ affichés avant persistance. | Callbacks sans résultat → mutations attendues, erreur visible, remise à zéro en `finally`, confirmation après enregistrement. |
| **M12** | [client/lib/export.ts:16](file:///C:/wrk/ResHPro/client/lib/export.ts#L16) | Échappement CSV sans neutralisation des formules. | Une valeur textuelle peut être interprétée comme formule par un tableur. La gravité dépend de celui-ci et de ses protections. | Chaîne brute → sérialisation distinguant nombres et textes, neutralisation des préfixes dangereux et gestion CR/LF. |
| **M13** | [client/pages/Financier.tsx:167](file:///C:/wrk/ResHPro/client/pages/Financier.tsx#L167), [client/pages/hebergement/GestionChambres.tsx:1937](file:///C:/wrk/ResHPro/client/pages/hebergement/GestionChambres.tsx#L1937), [client/lib/export.ts:142](file:///C:/wrk/ResHPro/client/lib/export.ts#L142) | Fonctions/composants disproportionnés mélangeant règles, effets et présentation. | Revue difficile, changements largement propagés et tests unitaires coûteux à isoler. | Composant monolithique → extraction des calculs purs, transitions métier et sous-vues selon leurs responsabilités réelles. |
| **M14** | [tsconfig.json:21](file:///C:/wrk/ResHPro/tsconfig.json#L21), [shared/api.ts:45](file:///C:/wrk/ResHPro/shared/api.ts#L45), [61](file:///C:/wrk/ResHPro/shared/api.ts#L61), [server/routes/users.ts:13](file:///C:/wrk/ResHPro/server/routes/users.ts#L13) | Typage permissif et contrats runtime absents. `ChambreMaintenance` est déclaré deux fois : TypeScript fusionne les interfaces. | Champs contradictoires, valeurs invalides acceptées aux frontières, `.trim()` sur mauvais type provoquant un 500. | Interfaces trop larges/casts → schémas runtime aux entrées, unions discriminées et déclaration unique des modèles. |
| **M15** | [client/services/firestore/utils.ts:33](file:///C:/wrk/ResHPro/client/services/firestore/utils.ts#L33), [client/services/firestore/superadmin.ts:21](file:///C:/wrk/ResHPro/client/services/firestore/superadmin.ts#L21), [client/components/RoomCalendar.tsx:168](file:///C:/wrk/ResHPro/client/components/RoomCalendar.tsx#L168) | Collections complètes, scans répétés et lectures séquentielles par tenant. | Coût mémoire/réseau croissant ; calendrier proportionnel aux cellules × réservations × séjours. Le listing super-admin comporte une lecture initiale puis deux lectures par tenant. | Chargement total → requêtes bornées, pagination réelle, indexation mémoire et agrégats adaptés. Latences effectives **[Inconnue]**. |
| **M16** | [client/services/firestore/reservations.spec.ts:138](file:///C:/wrk/ResHPro/client/services/firestore/reservations.spec.ts#L138), [315](file:///C:/wrk/ResHPro/client/services/firestore/reservations.spec.ts#L315), [package.json:22](file:///C:/wrk/ResHPro/package.json#L22) | Très peu de tests ; certains testent une logique recopiée au lieu de la fonction de production. | Le test d’isolation peut réussir alors que le helper réellement utilisé rapproche les mauvais dossiers. Aucun test dédié trouvé pour règles, comptes, paie, exports ou concurrence. | Algorithme dupliqué dans le test → appeler la fonction réelle ; ajouter tests de frontières et d’intégration isolés. |
| **M17** | [package-lock.json:8](file:///C:/wrk/ResHPro/package-lock.json#L8), [package.json:27](file:///C:/wrk/ResHPro/package.json#L27), [85](file:///C:/wrk/ResHPro/package.json#L85), [vite.config.server.ts:33](file:///C:/wrk/ResHPro/vite.config.server.ts#L33) | Deux lockfiles divergent : trois dépendances DnD absentes du manifeste racine npm verrouillé. `cors` reste externe au build mais en dépendance de développement. | Installation/reproduction fragile ; démarrage susceptible d’échouer avec les dépendances de production seules. Node exécuté : **24.16.0**, hors plage déclarée 22.x. | Gestion mixte → un gestionnaire et lockfile, runtime aligné, dépendances nécessaires à l’exécution correctement classées. |
| **M18** | [server/index.ts:22](file:///C:/wrk/ResHPro/server/index.ts#L22), [40](file:///C:/wrk/ResHPro/server/index.ts#L40), [vite.config.ts:4](file:///C:/wrk/ResHPro/vite.config.ts#L4) | Endpoint d’écriture de mock enregistré sans auth ni condition de développement ; fichier cible absent. Configuration Vite couplée au bootstrap Admin. | Surface inutile et erreurs exposées ; build client lié aux identifiants serveur. **Aucune écriture exploitable sur le mock actuel n’est démontrée**, puisqu’il manque. | Résidu de développement → retirer l’endpoint ; découpler la configuration de build du démarrage Firebase Admin. |
| **M19** | [server/node-build.ts:35](file:///C:/wrk/ResHPro/server/node-build.ts#L35), [client/services/firestore/factures.ts:117](file:///C:/wrk/ResHPro/client/services/firestore/factures.ts#L117), [scripts/check-data.js:23](file:///C:/wrk/ResHPro/scripts/check-data.js#L23) | Arrêt immédiat présenté comme gracieux ; erreurs métier absorbées ; diagnostics pouvant exporter des données brutes. | Requêtes interrompues, opérations partiellement réussies difficiles à retracer, données personnelles dans les diagnostics. | `process.exit`/logs bruts → fermeture HTTP contrôlée, échecs propagés, événements corrélés et données minimisées. |
| **M20** | [client/App.tsx:86](file:///C:/wrk/ResHPro/client/App.tsx#L86), [100](file:///C:/wrk/ResHPro/client/App.tsx#L100), [113](file:///C:/wrk/ResHPro/client/App.tsx#L113), [client/pages/Dashboard.tsx:503](file:///C:/wrk/ResHPro/client/pages/Dashboard.tsx#L503) | Redirections relatives répétant le préfixe du module ; navigation mensuelle par pas de trente jours. | URL telle que `…/resto/resto/plan` ; bouton « mois suivant » pouvant rester dans le même mois. | Préfixes dupliqués/`addDays(30)` → chemins relatifs corrects et opérations calendaires mensuelles. |

### 3.4 Faibles ou latentes

| ID | Localisation exacte | Problème | Risque / impact | Actuel → proposé minimal |
|---|---|---|---|---|
| **F01** | [client/layout/AppLayout.tsx:900](file:///C:/wrk/ResHPro/client/layout/AppLayout.tsx#L900), [client/pages/Index.tsx:4](file:///C:/wrk/ResHPro/client/pages/Index.tsx#L4), [client/App.tsx:5](file:///C:/wrk/ResHPro/client/App.tsx#L5) | Code résiduel, pages non raccordées et déclarations inutilisées. | Bruit de maintenance ; ambiguïté sur les parcours réellement supportés. Les 57 fichiers hors graphe ne sont pas tous équivalents à du code à supprimer immédiatement. | Résidus vérifiés → suppression ciblée ; distinguer composants réutilisables volontairement conservés et code abandonné. |
| **F02** | [client/components/ui/carousel.tsx:113](file:///C:/wrk/ResHPro/client/components/ui/carousel.tsx#L113), [client/hooks/use-toast.ts:53](file:///C:/wrk/ResHPro/client/hooks/use-toast.ts#L53), [client/contexts/TenantContext.tsx:73](file:///C:/wrk/ResHPro/client/contexts/TenantContext.tsx#L73) | Désabonnement incomplet de composants non raccordés ; timers conservés ; logo avec horodatage renouvelé à chaque rendu. | Dette latente de nettoyage et cache d’image neutralisé. **Pas de fuite mémoire active démontrée** pour les wrappers inutilisés. | Nettoyage asymétrique/cache-busting permanent → nettoyage symétrique et version d’asset stable. |

### Lecture transversale des six axes demandés

Le protocole annonce six axes mais en énumère cinq ; **les tests et la vérifiabilité constituent ici le sixième**.

- **Architecture et données :** organisation de départ cohérente, mais invariants distribués entre pages, hooks et documents. Firestore ne fournit pas automatiquement les contraintes relationnelles manquantes.
- **Complexité et duplication :** tailles élevées mesurées ; duplication effective des transitions, rapprochements et calculs.
- **Sécurité :** problèmes démontrés d’autorisation, de séparation des tenants, d’exposition de secret et d’encodage HTML.
- **Performance et erreurs :** chargements complets, jointures client répétées, écritures partielles et erreurs masquées.
- **Contrats et lisibilité :** types partagés utiles, mais trop permissifs ; documentation parfois plus forte que les garanties du code.
- **Tests :** couverture fonctionnelle réelle **[Inconnue]** ; absence de protections automatisées trouvées sur les chemins les plus sensibles.

Aucune injection SQL ni fuite de pool SQL n’est affirmée : la persistance observée est Firestore, avec des scripts RTDB hérités. Aucun index précis ne peut être déclaré manquant sans connaître les index déployés et les requêtes à conserver.

---

## 4. Plan de remédiation tactique

### 4.1 Quick wins — modifications localisées de moins de quinze minutes

Estimations pour le **correctif local**, hors déploiement et campagne complète de non-régression.

| Priorité | Action | Résultat immédiat attendu |
|---|---|---|
| P0 | Remplacer le garde super-admin par le seul claim strict, supprimer le motif d’email | Fermer C02 |
| P0 | Interdire le compte de service dans Vite et limiter l’écoute locale | Réduire l’exposition C04 ; ne remplace pas une rotation si nécessaire |
| P0 | Rendre l’éditeur fictif de permissions non modifiable et afficher le statut source | Supprimer une fausse garantie de sécurité |
| P1 | Mémoriser les entrées de chambres et stabiliser l’effet de sélection | Stopper la boucle E19 |
| P1 | Imposer l’appartenance à la réservation dans les helpers de rapprochement | Corriger E09 avec un test de collision `stay_1` |
| P1 | Faire passer « Valider & Encaisser » par la conversion dédiée | Supprimer cette divergence ; l’atomicité reste à traiter |
| P1 | Remplacer les écarts aléatoires par les données enregistrées | Rendre le Dashboard stock factuel |
| P2 | Corriger les trois redirections et la navigation mensuelle | Éliminer les erreurs de navigation identifiées |

**À ne pas classer comme simple quick win :** la réécriture des règles Firestore, la sécurisation complète du cycle des comptes, les transactions financières et la correction globale des caches. Leur validation est transversale.

### 4.2 Chantiers structurels

#### P0 — Rétablir les frontières de confiance

1. Vérifier l’appartenance réelle de chaque compte cible avant mutation.
2. Réserver les opérations globales au claim super-admin.
3. Définir une matrice **rôle × collection × opération**, appliquée dans les règles/API.
4. Interdire au client de modifier les champs de confiance : rôle autoritatif, compteurs, états comptables protégés.
5. Supprimer les replis qui transforment un refus ou une panne API en succès apparent.
6. Examiner l’utilisation passée des identifiants présents dans les scripts et organiser leur rotation si nécessaire.

**Avant toute publication de règles :** tests sur émulateur. Une règle plus restrictive mais non testée peut interrompre tous les parcours.

#### P1 — Rendre les opérations métier atomiques et rejouables sans doublon

- **Facturation :** une transition officielle unique, avec identité immuable, contrôle de version et idempotence.
- **Stock :** mouvements identifiés conservant les quantités réellement consommées ; restitution de ces mouvements, pas recalcul depuis la recette actuelle.
- **Paie :** unicité employé/période ; avances rattachées au bulletin ; annulation/régénération cohérente.
- **Réservations :** garantie d’occupation commune aux créations et modifications, avec arbitrage des demandes concurrentes.
- **Paiements :** mouvements datés indépendants des statuts des factures.

#### P1 — Stabiliser les modèles et l’historique

- Dates civiles hôtelières représentées explicitement, sans dépendre du fuseau du poste.
- Identifiants immuables pour chambres, tables, séjours et lignes.
- Prix et paramètres convenus conservés lors des éditions.
- Archivage des ressources référencées plutôt que suppression aveugle.
- Validation runtime des entrées ; unions discriminées pour les variantes réellement différentes.
- Politique explicite des montants, quantités, arrondis et valeurs nulles.

#### P2 — Réduire le couplage frontend

Extraire progressivement des grandes pages 

1. les fonctions de calcul pures ;
2. les transitions métier ;
3. les lectures/écritures ;
4. les sous-vues.

L’objectif n’est pas de multiplier les abstractions : **une règle doit avoir un propriétaire et un chemin d’application unique**.

Uniformiser ensuite les clés de cache tenantées, les transitions de session et les états chargement/erreur.

#### P2 — Industrialiser vérification et exploitation

- Un gestionnaire de paquets et un lockfile de référence.
- Version Node alignée avec la plage supportée.
- Vérifications indépendantes des identifiants Firebase de production.
- Tests de règles, API, concurrence et exports.
- Scripts destructifs en simulation par défaut, avec cible explicite.
- Logs structurés sans secrets ; identifiants d’opération et résultat final.
- Procédure de sauvegarde/restauration testée : son existence actuelle est **[Inconnue]**.

### 4.3 Critères objectifs de validation

| Domaine | Critère de réussite |
|---|---|
| Super-admin | Tout token sans `superAdmin === true` reçoit un refus, indépendamment du rôle ou de l’email |
| Comptes inter-tenants | Création conflictuelle, modification et suppression d’un compte B par A : refus **avant toute mutation Auth/Firestore** |
| Règles Firestore | Matrice automatisée couvrant utilisateurs anonymes, rôles ordinaires, administrateurs, super-admins et tenant étranger |
| Session/cache | Changer de tenant ou de compte ne restitue aucun document du contexte précédent, même avec réseau lent ou erreur |
| Facturation | Appels concurrents/rejoués : une seule transition, un seul document métier, aucun double mouvement |
| Stocks | Stock final égal à l’initial plus les mouvements ; annuler deux fois ne restitue qu’une fois ; changement ultérieur de recette sans effet rétroactif |
| Réservations | Deux créations concurrentes sur la même nuit ne produisent pas deux occupations acceptées |
| Dates | Résultats identiques dans plusieurs fuseaux ; départ exclusif ; jours intermédiaires libres ; comportement horaire vérifié séparément |
| Paie | Une paie par employé/période ; aucune avance non approuvée déduite ; impression et montants enregistrés strictement cohérents |
| Pannes | Échec injecté à chaque étape : pas de succès affiché, pas d’état partiel invisible, reprise sans doublon |
| Exports | Balisage traité comme texte ; attributs/URL validés ; formules CSV neutralisées |
| UI | Test navigateur de création/édition, erreurs réseau, navigation avec brouillon et absence de boucle de rendu |
| Performance | Mesurer lectures Firestore, durée de rendu et latence p95 sur jeux représentatifs ; requêtes bornées plutôt que dépendantes de tout l’historique |
| Simplicité | Une seule implémentation testée pour chaque règle critique ; réduction du nombre de fichiers touchés par les trois scénarios d’évolution |

### Ordre recommandé

**Autorisation et secrets → intégrité comptable/paie/réservations → isolation des caches → erreurs métier et exports → performance et nettoyage.**

Aucune correction n’a été appliquée ; la priorité est de sécuriser les frontières d’accès et les opérations métier avant d’engager un refactoring esthétique.
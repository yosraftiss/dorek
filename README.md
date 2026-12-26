# Dorek دورك

**Le ticket d'hôpital à distance, qui vous dit quand partir de la maison.**

En arabe, en français et en anglais. Avec des images, avec la voix, par SMS ou sur une borne.

**[Essayer Dorek en ligne](https://br-ancient-rice-bhtgwtyv-dorek.compute.c-10.eu-central-1.aws.neon.tech/)** : l'hôpital de démonstration est ouvert à tous, avec des personnes fictives et un temps dix fois plus rapide.

![Écrans du patient : choix du médecin, ticket, départ, mode vocal, téléphone simple](docs/patient.png)

## Le problème

À l'hôpital, on arrive très tôt pour « prendre sa place », puis on attend des heures dans une salle pleine. Dorek garde la place de la personne pendant qu'elle reste chez elle, puis lui dit **à quelle heure sortir** : attente dans la file, moins le trajet, moins une marge de sécurité.

## Ce que fait l'application

| Pour qui | Fonctions |
| --- | --- |
| **Patient** | Ticket en deux touches et sans compte, heure de départ, notification du téléphone, décalage du tour, rendez-vous avec rappels, médicaments du jour, ordonnances, dossier de santé, tickets pour la famille |
| **Personne non-voyante** | Mode tout vocal avec trois grandes zones : précédent, valider, suivant. Compatible clavier et lecteur d'écran |
| **Personne qui ne lit pas** | Choix en images et aide vocale qui lit chaque page et chaque bouton |
| **Sans smartphone** | Menu SMS à chiffres et borne qui imprime un ticket |
| **Médecin** | Appel du suivant, dossier avec accord du patient, alerte d'allergie, ordonnance envoyée au patient, annonce d'un retard |
| **Accueil** | Inscription, arrivées, priorités vérifiées, écran de la salle sans aucun nom |
| **Direction** | Services, équipe, horaires, tableau BI, prévision par heure, simulation « et si ? », export CSV pour Power BI |
| **Plateforme (SaaS)** | Chaque hôpital crée son espace. Ses données sont séparées de celles des autres |

![Espace du médecin](docs/medecin.png)
![Tableau BI](docs/bi.png)

## Essayer sur son ordinateur

Il faut seulement [Node.js](https://nodejs.org) 20.19 ou plus. Aucune base de données à installer.

```bash
git clone https://github.com/yosraftiss/dorek
cd dorek
npm install
npm run build
npm start
```

Ouvrez <http://localhost:3000>. Un hôpital de démonstration est déjà prêt : page « Connexion », puis choisissez une porte (patient, médecin, accueil, direction).

Pour modifier le code avec rechargement automatique : `npm run dev`, puis <http://localhost:5173>.

## Comment ça marche

```mermaid
flowchart LR
  P[Téléphone du patient<br/>React] -->|/api| S[Serveur<br/>Node.js + Express]
  H[Médecin, accueil,<br/>direction] -->|/api| S
  T[SMS et borne] --> S
  S --> D[(PostgreSQL)]
  S -->|notification, SMS| P
  C[Tâche planifiée] -->|/api/tick| S
```

**Le calcul de l'heure de départ** est dans [`shared/estimate.js`](shared/estimate.js) :

1. Attente = (temps restant chez le médecin + personnes avant moi × durée moyenne) ÷ nombre de médecins.
2. La durée moyenne part du réglage de l'hôpital, puis s'ajuste avec les 15 dernières consultations.
3. On garde le début de la fourchette, pour ne pas arriver trop tard.
4. **Départ = début de la fourchette − trajet − marge.**

Si la personne est en retard, elle ne perd pas sa place : les présents passent avant, puis elle entre dès son arrivée.

### Les dossiers

| Dossier | Contenu |
| --- | --- |
| `client/` | Interface React. `pages/` contient un fichier par espace |
| `server/` | API Express. `queue.js` : règles de la file. `notify.js` : alertes. `routes/` : les adresses de l'API |
| `shared/` | Code commun : calcul, textes en trois langues, simulation |
| `tests/` | Tests du calcul, de l'API et parcours dans un vrai navigateur |
| `preview/` | Aperçu sans serveur : la base tourne dans la page |
| `deploy/` | Lanceur pour Neon |

## Tests

```bash
npm test        # calcul, API, sécurité, séparation entre hôpitaux
npm run e2e     # 17 parcours dans Chrome (après npm run build)
```

À chaque envoi sur `main`, GitHub lance ces tests, aussi sur un vrai PostgreSQL. Si tout passe, la version part dans la branche `release` et le serveur en ligne la prend à son prochain démarrage.

## Sécurité et vie privée

- La position du téléphone n'est jamais envoyée : le téléphone calcule la distance lui-même.
- Le dossier de santé, les notes et les ordonnances sont chiffrés dans la base (AES-256-GCM).
- Le médecin ouvre un dossier seulement pendant la consultation, avec l'accord du patient, et chaque ouverture est visible par le patient.
- L'accueil ne voit aucune information médicale. L'écran de la salle montre des numéros, jamais des noms.
- Mots de passe hachés (scrypt), sessions en cookie `HttpOnly`, protection contre les requêtes d'autres sites, limite du nombre d'essais.
- Le patient peut télécharger ses données et supprimer son compte.

## Mettre en ligne

**Neon (base et serveur)** : créez un projet, puis une fonction `dorek` avec `deploy/launcher.mjs`. Ajoutez les variables secrètes `DATA_KEY` et `OWNER_SETUP_KEY`, puis ouvrez `/setup#votre-clé` une fois pour choisir le mot de passe du propriétaire. Après chaque visite, le serveur veille jusqu’à 14 minutes tant que quelqu’un attend une alerte ; une tâche planifiée appelle `/api/tick` pour le reste de la journée.

**Autre hébergeur** : le `Dockerfile` suffit, avec une base PostgreSQL dans `DATABASE_URL`. Toutes les variables sont expliquées dans [`.env.example`](.env.example).

## Avant de l'utiliser avec de vrais patients

Dorek est un projet en développement. Il faut encore :

- un accord écrit avec un hôpital pilote ;
- l'autorisation de l'INPDP pour les données de santé, y compris si elles sont hébergées hors de Tunisie ;
- un contrat SMS avec un opérateur (sans lui, les SMS sont simulés) ;
- un hébergement payant avec sauvegardes, et un audit de sécurité indépendant ;
- la validation médicale de la liste d'allergies, qui est une aide simple et ne remplace pas le jugement du médecin.

Dorek ne remplace ni un médecin ni les secours. En cas de danger : **190**.

---

Projet de Yosra Ftiss. Tous droits réservés.

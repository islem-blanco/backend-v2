# 📚 Guide Complet des Codes Sources — Shiftter IoT Backend v2
### Soutenance Technique — Maîtrise Totale du Code

---

## 🗺️ Plan du Document

1. [Vue d'ensemble et Architecture](#1-vue-densemble-et-architecture)
2. [Configuration : `.env` et `package.json`](#2-configuration--env-et-packagejson)
3. [Serveur principal : `server.js`](#3-serveur-principal--serverjs)
4. [Passerelle MQTT : `mqtt-bridge.js`](#4-passerelle-mqtt--mqtt-bridgejs)
5. [Détecteur de Chocs : `shock-detector.js`](#5-détecteur-de-chocs--shock-detectorjs)
6. [Modèles de Données (MongoDB)](#6-modèles-de-données-mongodb)
   - [`models/Kit.js`](#61-modelskitjs)
   - [`models/SensorData.js`](#62-modelssensordatajs)
   - [`models/ShockAlert.js`](#63-modelsshockalertjs)
7. [Services Applicatifs](#7-services-applicatifs)
   - [`services/KitService.js`](#71-serviceskitservicejs)
   - [`services/SensorService.js`](#72-servicessensorservicejs)
8. [Routes API](#8-routes-api)
   - [`routes/kit.routes.js`](#81-routeskitroutesjs)
   - [`routes/sensor.routes.js`](#82-routessensorroutesjs)
9. [Contrôleurs API](#9-contrôleurs-api)
   - [`controllers/kit.controller.js`](#91-controllerskitcontrollerjs)
   - [`controllers/sensor.controller.js`](#92-controllerssensorcontrollerjs)
10. [Code Embarqué ESP32 : `code_pfe.ino`](#10-code-embarqué-esp32--code_pfeinoo)
11. [Flux de Données Complet (Scénarios)](#11-flux-de-données-complet-scénarios)
12. [Tous les Événements Socket.io](#12-tous-les-événements-socketio)
13. [Tous les Endpoints API](#13-tous-les-endpoints-api)

---

## 1. Vue d'ensemble et Architecture

### Objectif du projet
**Shiftter** est un système de suivi de colis IoT en temps réel. Un kit physique (ESP32 + SIM808 + capteurs) est fixé sur chaque colis. Il surveille en permanence :
- Les **chocs et chutes** via un accéléromètre/gyroscope MPU6050
- La **température et l'humidité** via un capteur DHT22
- La **position GPS** via le module GSM/GPS SIM808

Toutes ces données sont transmises via **MQTT sur réseau GPRS (carte SIM)** au backend Node.js.

### Philosophie de la version 2 (Sans IA)
La version 1 utilisait des API d'intelligence artificielle cloud (Groq, modèles LSTM). La v2 déporte la détection au plus près des capteurs — **directement sur l'ESP32** — via un algorithme à seuils physiques. Le serveur effectue uniquement un double-contrôle léger.

**Avantages concrets :**
- Fonctionne sans connexion internet (détection locale)
- Consomme très peu d'énergie
- Réponse quasi-instantanée au choc détecté
- Coût zéro en API d'IA

### Diagramme d'architecture

```
[Kit IoT : ESP32 + SIM808 + MPU6050 + DHT22]
         │
         │  MQTT sur GPRS (réseau mobile)
         ▼
[Broker HiveMQ broker.hivemq.com:1883]
         │
         │  mqtt-bridge.js souscrit aux topics
         ▼
[mqtt-bridge.js] ──────► [shock-detector.js]
         │                    (double-check mag)
         │
    ┌────┴──────────────────────────────┐
    ▼                                   ▼
[MongoDB]                        [Socket.io]
(SensorData, ShockAlert, Kit)    (Dashboard en temps réel)
         ▲
         │  API REST HTTP
[Controllers + Routes] ◄─── [Frontend / Postman]
```

### Arborescence des fichiers
```
shiftter-backend-v2/
├── .env                         ← Variables d'environnement (secrets)
├── package.json                 ← Dépendances npm
├── server.js                    ← Point d'entrée principal
├── mqtt-bridge.js               ← Pont MQTT ↔ Backend
├── shock-detector.js            ← Algorithme de détection de chocs
├── models/
│   ├── Kit.js                   ← Schéma MongoDB kit IoT
│   ├── SensorData.js            ← Schéma MongoDB télémétrie
│   └── ShockAlert.js            ← Schéma MongoDB alertes choc
├── services/
│   ├── KitService.js            ← Logique métier des kits
│   └── SensorService.js         ← Logique métier des capteurs
├── controllers/
│   ├── kit.controller.js        ← Handlers HTTP pour kits
│   └── sensor.controller.js     ← Handlers HTTP pour capteurs
├── routes/
│   ├── kit.routes.js            ← Routes /api/kits
│   └── sensor.routes.js         ← Routes /api/sensors
└── code_pfe/
    └── code_pfe.ino             ← Code Arduino ESP32 embarqué
```

---

## 2. Configuration : `.env` et `package.json`

### `.env` — Variables d'environnement

```
PORT=4000
MONGO_URI=mongodb://localhost:27017/shiftterdb
MQTT_BROKER=mqtt://broker.hivemq.com:1883
SHOCK_MAGNITUDE_THRESHOLD=1.2
SHOCK_COOLDOWN_MS=5000
```

**Explication ligne par ligne :**

| Variable | Valeur | Rôle |
|---|---|---|
| `PORT` | `4000` | Port TCP sur lequel le serveur Express écoute les requêtes HTTP |
| `MONGO_URI` | `mongodb://localhost:...` | Adresse de connexion à la base de données MongoDB locale |
| `MQTT_BROKER` | `mqtt://broker.hivemq.com:1883` | URL du broker MQTT public HiveMQ (intermédiaire de messagerie) |
| `SHOCK_MAGNITUDE_THRESHOLD` | `1.2` | Seuil de magnitude en *g* au-dessus duquel le serveur considère un choc |
| `SHOCK_COOLDOWN_MS` | `5000` | Durée minimale en ms entre deux alertes du même kit (évite les doublons) |

> **Pourquoi utiliser `.env` ?** Pour ne jamais mettre d'informations sensibles (URL de base de données, tokens, ports) directement dans le code source. Le fichier `.env` est **ignoré par Git** (`.gitignore`), il ne sera donc jamais partagé publiquement.

### `package.json` — Dépendances du projet

```json
{
  "name": "shiftter-backend-v2",
  "version": "2.0.0",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "dev": "nodemon server.js"
  },
  "dependencies": {
    "cors": "^2.8.6",
    "dotenv": "^16.4.5",
    "express": "^4.18.2",
    "mongoose": "^8.3.0",
    "mqtt": "^5.7.3",
    "socket.io": "^4.7.5"
  },
  "devDependencies": {
    "nodemon": "^3.1.0"
  }
}
```

**Rôle de chaque dépendance :**

| Package | Rôle dans le projet |
|---|---|
| `express` | Framework web Node.js pour gérer les routes HTTP REST (GET, POST, DELETE...) |
| `mongoose` | Bibliothèque ODM (*Object Document Mapper*) pour interagir avec MongoDB via des schémas JavaScript |
| `mqtt` | Client MQTT pour Node.js — permet de se connecter au broker et de s'abonner/publier des messages |
| `socket.io` | Gestion des WebSockets — permet de pousser des données en temps réel vers les clients connectés |
| `cors` | Middleware Express qui ajoute des en-têtes HTTP pour autoriser les requêtes depuis d'autres origines (Cross-Origin Resource Sharing) |
| `dotenv` | Charge automatiquement les variables du fichier `.env` dans `process.env` |
| `nodemon` | (Dev uniquement) Redémarre automatiquement le serveur dès qu'un fichier est modifié |

---

## 3. Serveur principal : `server.js`

Ce fichier est le **point d'entrée** de toute l'application backend. Il orchestre le démarrage de tous les composants dans un ordre précis.

### Ordre de démarrage
1. Chargement des variables d'environnement (`.env`)
2. Création de l'application Express
3. Création du serveur HTTP
4. Attachement de Socket.io au serveur HTTP
5. Connexion à MongoDB
6. Démarrage du serveur sur le port 4000
7. Lancement du pont MQTT

### Analyse détaillée

```javascript
require('dotenv').config();
```
> Charge immédiatement toutes les variables du fichier `.env` dans `process.env`. Doit être la **première ligne** avant tout autre `require`, sinon les autres modules ne trouveront pas les variables.

```javascript
process.on('uncaughtException', (err) => { ... });
process.on('unhandledRejection', (reason) => { ... });
```
> Intercepte les erreurs critiques non gérées pour les loguer proprement sans faire planter silencieusement le process Node.js.

```javascript
const app        = express();
const httpServer = http.createServer(app);
```
> On sépare l'application Express (`app`) du serveur HTTP (`httpServer`). C'est obligatoire pour brancher Socket.io sur le même port que l'API REST.

```javascript
const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});
```
> Instancie Socket.io en le branchant sur le serveur HTTP. Le `cors: { origin: '*' }` autorise n'importe quelle origine (dashboard, mobile...) à se connecter. En production, on restreindrait à l'URL exacte du frontend.

```javascript
app.set('io', io);
app.set('sendCommand', sendCommand);
```
> Stocke les instances `io` et `sendCommand` dans l'application Express pour qu'elles soient accessibles depuis n'importe quel contrôleur via `req.app.get('io')`.

```javascript
io.on('connection', async (socket) => {
  const kits = await Kit.find().lean();
  kits.forEach(k => socket.emit('kit_status_update', { ... }));
});
```
> **Initialisation du client** : dès qu'un nouveau client WebSocket se connecte (ouverture du dashboard), le serveur lui envoie immédiatement l'état actuel de tous les kits pour que l'interface s'affiche correctement dès le chargement.

```javascript
mongoose.connect(MONGO_URI).then(() => {
  httpServer.listen(PORT, () => {
    startMqttBridge(io);
  });
});
```
> **Ordre critique** : On ne démarre le serveur HTTP et le pont MQTT qu'une fois la connexion MongoDB établie. Si MongoDB n'est pas disponible, le reste ne démarre pas. C'est une bonne pratique pour éviter les erreurs de "base non disponible" en cours d'exécution.

---

## 4. Passerelle MQTT : `mqtt-bridge.js`

Ce fichier est le **cœur du backend IoT**. Il fait le lien entre les données physiques envoyées par les kits et toute la logique applicative (sauvegarde, alertes, temps réel).

### Les 5 Topics MQTT souscrits

```javascript
const TOPICS = {
  DHT:    'sahra/dht',      // Température + Humidité
  GPS:    'sahra/gps',      // Coordonnées GPS + Ville
  SENSOR: 'sahra/sensor',   // Accélération MPU6050 (Chocs)
  STATUS: 'sahra/status',   // Événements de vie du kit
  CMD:    'sahra/commande',  // Commandes Dashboard → Kit
};
```

> En MQTT, un "topic" est comme une chaîne de TV. Le broker HiveMQ diffuse les messages, et le serveur backend **s'abonne** à ces 5 chaînes pour recevoir tout ce que les kits émettent.

### Fonction `resolveColisId(data)`

```javascript
async function resolveColisId(data) {
  let pkg = data.package_id || data.colis_id || null;
  if (!pkg || pkg === '' || pkg === 'non_assigné') {
    const kit_id = (data.device || data.kit_id || 'SAHRA001').toUpperCase();
    try {
      const kit = await KitService.getById(kit_id);
      if (kit && kit.status === 'occupied') return kit.colis_id;
    } catch (_) {}
  }
  return pkg;
}
```

**Problème résolu** : Après un redémarrage (Deep Sleep), l'ESP32 ne se souvient pas forcément de son `package_id`. Cette fonction interroge la base de données pour retrouver le colis actuellement associé à ce kit physique.

**Logique :**
1. Si le payload MQTT contient déjà un `package_id` valide → l'utiliser directement
2. Sinon → chercher en base ce kit et, s'il est `occupied`, retourner son `colis_id`

### Fonction `startMqttBridge(io)`

```javascript
mqttClient = mqtt.connect(BROKER, {
  clientId:        `shiftter_v2_${Date.now()}`,
  clean:           true,
  reconnectPeriod: 5000,
  connectTimeout:  30000,
});
```

| Paramètre | Valeur | Signification |
|---|---|---|
| `clientId` | Unique avec timestamp | Identifie ce client sur le broker. Doit être unique. |
| `clean: true` | true | Session propre à chaque connexion (pas de files en attente) |
| `reconnectPeriod` | 5000ms | Délai de tentative de reconnexion automatique en cas de coupure |
| `connectTimeout` | 30000ms | Délai maximum pour établir la connexion initiale |

### Traitement des messages MQTT — `mqttClient.on('message', ...)`

#### Topic `sahra/dht` (Température / Humidité)
```javascript
await SensorService.saveReading({
  kit_id, colis_id,
  temperature: data.temperature,
  humidity:    data.humidity,
  ville:       data.ville || null,
});
io.emit('dht_update', { device: kit_id, temperature, humidity, ... });
```
> Sauvegarde en base + pousse l'événement `dht_update` vers tous les clients du dashboard.

#### Topic `sahra/gps` (Position GPS)
```javascript
await SensorService.saveReading({
  kit_id, colis_id,
  lat:     parseFloat(data.lat),
  lon:     parseFloat(data.lon),
  vitesse: parseFloat(data.vitesse || 0),
  ville:   data.ville || null,
});
io.emit('gps_update', { ... });
```
> Même logique : sauvegarde + diffusion temps réel. Le `parseFloat` normalise les coordonnées GPS (chaînes → nombres).

#### Topic `sahra/sensor` (Chocs MPU6050) — **Le plus important**

C'est ici que se produit toute la chaîne de traitement des chocs en **4 étapes** :

**Étape 1 : Sauvegarde brute**
```javascript
await SensorService.saveReading({
  kit_id, colis_id,
  magnitude: data.magnitude,
  shock:     Boolean(data.is_anomaly) || data.magnitude > 1.2,
  ax: data.ax, ay: data.ay, az: data.az,
});
```
> Toutes les lectures MPU6050 sont sauvegardées, qu'il y ait choc ou non. C'est l'historique brut complet.

**Étape 2 : Double-check par shock-detector.js**
```javascript
const result = analyzeShock({ ...data, device: kit_id });
```
> Appel du module de détection côté serveur. Résultat : `{ is_anomaly, severity, reason, confirmed_by_arduino, confirmed_by_server }`.

**Étape 3 : Diffusion temps réel**
```javascript
io.emit('sensor_update', {
  device:     kit_id,
  magnitude:  data.magnitude,
  is_anomaly: result.is_anomaly,
  severity:   result.severity,
  reason:     result.reason,
  ...
});
```
> Tous les clients du dashboard reçoivent immédiatement la mesure, qu'il y ait choc ou non (mise à jour du graphique en temps réel).

**Étape 4 : Sauvegarde et alerte de choc confirmé**
```javascript
if (result.is_anomaly) {
  await SensorService.saveShockAlert({ ... });
  io.emit('shock_alert', { device, magnitude, severity, ... });
}
```
> Seulement si le choc est confirmé : on crée un document `ShockAlert` dédié ET on pousse l'événement `shock_alert` (notification urgente sur le dashboard).

#### Topic `sahra/status` (Cycle de vie du kit)
```javascript
if (event === 'heartbeat')  { await KitService.heartbeat(kit_id); return; }
if (event === 'assigned')   { await KitService.markOccupied(kit_id, colis_id); }
if (event === 'delivered')  { await KitService.markFree(kit_id); resetCooldown(kit_id); }
```

| Événement | Déclencheur | Action serveur |
|---|---|---|
| `heartbeat` | Envoyé régulièrement par le kit | Met à jour `lastSeen` en base |
| `assigned` | Kit reçoit commande `assign` | Kit passe à `occupied` + lie le colis |
| `delivered` ou `free` | Kit reçoit commande `deliver`/`reset` | Kit passe à `free` + efface le colis |

#### Topic `sahra/commande` (Synchronisation des commandes)
```javascript
if (cmd === 'assign') {
  await KitService.markOccupied(target, pkg);
  io.emit('kit_status_update', { kit_id: target, status: 'occupied', colis_id: pkg });
}
```
> **Synchronisation bidirectionnelle** : Quand le dashboard envoie une commande à un kit, le serveur écoute aussi la confirmation sur ce topic et met à jour sa base de données en conséquence.

### Fonction `sendCommand(kit_id, cmd, package_id)`

```javascript
function sendCommand(kit_id, cmd, package_id = '') {
  if (!mqttClient || !mqttClient.connected) {
    console.error('MQTT non connecté');
    return false;
  }
  const payload = { kit_id: kit_id.toLowerCase(), cmd, package_id };
  mqttClient.publish(TOPICS.CMD, JSON.stringify(payload), { qos: 0 });
  return true;
}
```

> Permet aux **contrôleurs HTTP** d'envoyer une commande au kit physique. Le kit reçoit ce message JSON via son abonnement au topic `sahra/commande`.
>
> **`qos: 0`** = "fire and forget", pas de confirmation de réception. Suffisant pour les commandes non critiques.

### Événements de robustesse MQTT
```javascript
mqttClient.on('error',     e  => console.error('MQTT:', e.message));
mqttClient.on('reconnect', () => console.log('MQTT reconnexion…'));
mqttClient.on('offline',   () => console.warn('MQTT hors ligne'));
mqttClient.on('close',     () => console.warn('MQTT connexion fermée'));
```
> La bibliothèque `mqtt` gère la reconnexion automatique. Ces événements permettent de journaliser l'état de la connexion pour le débogage.

---

## 5. Détecteur de Chocs : `shock-detector.js`

Ce module implémente le **double-check serveur** : une vérification secondaire indépendante de l'ESP32.

### Constantes et état global

```javascript
const SHOCK_MAG      = parseFloat(process.env.SHOCK_MAGNITUDE_THRESHOLD || '1.2');
const SHOCK_COOLDOWN = parseInt(process.env.SHOCK_COOLDOWN_MS           || '5000');
const lastAlertPerDevice = {};
```

- `SHOCK_MAG` : Seuil de magnitude en *g*. Chargé depuis `.env`, valeur par défaut `1.2g`.
- `SHOCK_COOLDOWN` : Temps de silence en ms après une alerte. Par défaut `5000ms` (5 secondes).
- `lastAlertPerDevice` : **Map en mémoire** — `{ "SAHRA001": 1716298456789, "SAHRA002": ... }`. Stocke le timestamp de la dernière alerte pour chaque kit.

### Fonction `analyzeShock(data)` — Explication complète

```javascript
function analyzeShock(data) {
  const magnitude  = parseFloat(data.magnitude  || 0);
  const is_anomaly = Boolean(data.is_anomaly);
  const device     = (data.device || 'SAHRA001').toUpperCase();

  const now        = Date.now();
  const last       = lastAlertPerDevice[device] || 0;
  const inCooldown = (now - last) < SHOCK_COOLDOWN;
```

**Variables locales :**
- `magnitude` : Norme du vecteur accélération, en *g* (ex: `1.87`)
- `is_anomaly` : Ce que l'Arduino a décidé après ses 3 étapes (true/false)
- `inCooldown` : `true` si moins de 5 secondes se sont écoulées depuis la dernière alerte de CE kit

```javascript
  const serverDetected = magnitude > SHOCK_MAG && !inCooldown;
  const confirmed      = (is_anomaly || serverDetected) && !inCooldown;
```

| Condition | Signification |
|---|---|
| `serverDetected` | Le serveur a détecté un choc par magnitude seule, hors période de silence |
| `confirmed` | L'alerte finale est confirmée si : Arduino OU serveur détecte, ET hors cooldown |

**Calcul de la sévérité :**
```javascript
let severity = 'low';
if      (magnitude > 3.0) severity = 'high';
else if (magnitude > 1.8) severity = 'medium';
```

| Sévérité | Condition de magnitude |
|---|---|
| `low` | $1.2g < \text{magnitude} \leq 1.8g$ |
| `medium` | $1.8g < \text{magnitude} \leq 3.0g$ |
| `high` | $\text{magnitude} > 3.0g$ |

**Mise à jour du cooldown :**
```javascript
if (confirmed) {
  lastAlertPerDevice[device] = now;  // Enregistre l'heure exacte de l'alerte
  ...
}
```

**Valeur de retour en cas de NON-choc :**
```javascript
return {
  is_anomaly:           false,
  confirmed_by_arduino: false,
  confirmed_by_server:  false,
  severity: 'none',
  reason: inCooldown
    ? `Cooldown actif — ${Math.round((SHOCK_COOLDOWN - (now - last)) / 1000)}s restantes`
    : `Normal (mag=${magnitude.toFixed(2)}g ≤ seuil ${SHOCK_MAG}g)`,
};
```
> La `reason` indique précisément pourquoi ce n'est PAS une alerte — utile pour le débogage et l'affichage sur le dashboard.

### Fonction `resetCooldown(device)`
```javascript
function resetCooldown(device) {
  delete lastAlertPerDevice[(device || 'SAHRA001').toUpperCase()];
}
```
> Appelée quand un kit est libéré (livraison confirmée). Supprime l'entrée du map mémoire pour que le prochain kit associé à cet identifiant reparte de zéro.

---

## 6. Modèles de Données (MongoDB)

Les modèles Mongoose définissent la **structure des documents** stockés dans MongoDB. Chaque modèle correspond à une collection (équivalent d'une table SQL).

### 6.1 `models/Kit.js`

Représente un **kit IoT physique**.

```javascript
const kitSchema = new mongoose.Schema({
  kit_id: {
    type: String, required: true, unique: true, trim: true, uppercase: true,
  },
  status: {
    type: String, enum: ['free', 'occupied'], default: 'free',
  },
  colis_id: { type: String, default: null },
  lastSeen:  { type: Date,   default: null },
  description: { type: String, default: '' },
}, { timestamps: true });
```

| Champ | Type | Contrainte | Signification |
|---|---|---|---|
| `kit_id` | `String` | `unique`, `uppercase` | Identifiant physique du kit (ex: `SAHRA001`) |
| `status` | `String` | `enum: ['free', 'occupied']` | État courant du kit |
| `colis_id` | `String` | `null` si libre | ID du colis actuellement suivi |
| `lastSeen` | `Date` | — | Dernière fois que le kit a envoyé un signal |
| `description` | `String` | — | Note optionnelle (ex: "Kit de test bureau") |
| `createdAt`, `updatedAt` | `Date` | Auto (`timestamps: true`) | Horodatage de création et mise à jour |

> **`enum`** : Mongoose rejette automatiquement toute valeur hors `['free', 'occupied']`. Protection contre les erreurs de données.

### 6.2 `models/SensorData.js`

Stocke **toutes les lectures capteurs** (une entrée par mesure, quelle que soit sa nature).

```javascript
const sensorDataSchema = new mongoose.Schema({
  kit_id:   { type: String, required: true, uppercase: true },
  colis_id: { type: String, default: null, set: v => v ? v.toUpperCase() : null },

  // DHT22
  temperature: { type: Number, default: null },
  humidity:    { type: Number, default: null },

  // GPS (SIM808)
  lat:     { type: Number, default: null },
  lon:     { type: Number, default: null },
  vitesse: { type: Number, default: null },
  ville:   { type: String, default: null },

  // MPU6050
  shock:          { type: Boolean, default: false },
  magnitude:      { type: Number,  default: null },
  shock_duration: { type: Number,  default: null },
  ax: { type: Number, default: null },
  ay: { type: Number, default: null },
  az: { type: Number, default: null },

  receivedAt: { type: Date, default: Date.now },
}, { timestamps: false });
```

**Points clés :**
- `set: v => v ? v.toUpperCase() : null` : Un **setter Mongoose** qui transforme automatiquement `colis_id` en majuscules à l'enregistrement.
- `default: null` sur les champs numériques : Un document DHT n'aura pas de `lat`/`lon` (ils resteront `null`). Pas de champs séparés par type de capteur.
- `timestamps: false` : On gère manuellement `receivedAt` pour avoir l'heure exacte de réception.

### 6.3 `models/ShockAlert.js`

Collection **dédiée aux alertes de chocs confirmées** (sous-ensemble de SensorData, mais enrichi).

```javascript
const shockAlertSchema = new mongoose.Schema({
  kit_id:   { type: String, required: true, uppercase: true },
  colis_id: { type: String, default: null, set: v => v ? v.toUpperCase() : null },

  magnitude:       { type: Number, required: true },
  delta_magnitude: { type: Number, default: null },
  ax: { type: Number, default: null },
  ay: { type: Number, default: null },
  az: { type: Number, default: null },

  confirmed_by_arduino: { type: Boolean, default: false },
  confirmed_by_server:  { type: Boolean, default: false },

  severity:   { type: String, default: 'low' },
  reason:     { type: String, default: '' },
  ville:      { type: String, default: null },
  receivedAt: { type: Date,   default: Date.now },
});
```

**Champs spécifiques aux alertes :**
- `delta_magnitude` : Variation brusque de magnitude entre deux mesures consécutives. Utile pour discriminer un choc soudain d'une montée progressive.
- `confirmed_by_arduino` : L'algorithme 3 étapes de l'ESP32 a validé.
- `confirmed_by_server` : Le serveur a aussi détecté par magnitude.
- `severity` : Gravité calculée par le serveur (`low`, `medium`, `high`).
- `reason` : Texte explicatif lisible par un humain.

---

## 7. Services Applicatifs

Les services encapsulent la **logique métier**. Les contrôleurs les appellent mais n'accèdent jamais directement aux modèles.

### 7.1 `services/KitService.js`

```javascript
class KitService {
  async create(kit_id, description = '') { ... }
  async getAll()                         { ... }
  async getFree()                        { ... }
  async getById(kit_id)                  { ... }
  async markOccupied(kit_id, colis_id)   { ... }
  async markFree(kit_id)                 { ... }
  async heartbeat(kit_id)               { ... }
  async delete(kit_id)                   { ... }
}
module.exports = new KitService();  // Singleton
```

> Le `module.exports = new KitService()` exporte une **instance unique** (singleton). Cela signifie que toutes les parties du code partagent le même objet.

#### Méthode `markOccupied(kit_id, colis_id)`
```javascript
async markOccupied(kit_id, colis_id = null) {
  const kit = await Kit.findOneAndUpdate(
    { kit_id: kit_id.toUpperCase() },
    { $set: { status: 'occupied', colis_id, lastSeen: new Date() } },
    { new: true }
  );
  if (!kit) throw new Error(`Kit ${kit_id} introuvable`);
  return kit;
}
```
- `findOneAndUpdate` : Cherche ET met à jour en **une seule opération atomique** MongoDB.
- `$set` : Opérateur MongoDB pour ne mettre à jour que ces 3 champs (sans toucher aux autres).
- `{ new: true }` : Retourne le document **après** modification (pas avant).
- Si le kit n'existe pas → **exception** lancée (gérée par le contrôleur).

#### Méthode `heartbeat(kit_id)`
```javascript
async heartbeat(kit_id) {
  await Kit.updateOne(
    { kit_id: kit_id.toUpperCase() },
    { $set: { lastSeen: new Date() } }
  );
}
```
> Simple et sans retour. Met à jour juste `lastSeen` pour savoir que le kit est "vivant". Utilisé pour détecter les kits éteints ou hors réseau.

#### Méthode `delete(kit_id)`
```javascript
async delete(kit_id) {
  const kit = await Kit.findOne({ kit_id: kit_id.toUpperCase() });
  if (!kit) throw new Error(`Kit introuvable`);
  if (kit.status === 'occupied')
    throw new Error(`Kit occupé — libérez-le d'abord`);
  await Kit.deleteOne({ kit_id: kit_id.toUpperCase() });
  return { deleted: true };
}
```
> **Règle métier** : On ne peut pas supprimer un kit actuellement assigné à un colis. Le service protège cette contrainte.

### 7.2 `services/SensorService.js`

```javascript
const TEMP_MAX = 40;  // °C — seuil haut
const TEMP_MIN = 0;   // °C — seuil bas
let _io = null;       // instance Socket.io partagée

class SensorService {
  init(ioInstance) { _io = ioInstance; }
  ...
}
```

> `init(io)` est appelé depuis `mqtt-bridge.js` au démarrage pour injecter l'instance Socket.io. Le service peut alors émettre des événements temps réel directement.

#### Méthode `saveReading(data)` — Analyse complète

```javascript
async saveReading(data) {
  const shockDuration = data.shock_duration != null
    ? parseInt(data.shock_duration)
    : data.duration_ms != null ? parseInt(data.duration_ms) : 0;

  const isShock = Boolean(data.shock) || shockDuration > 0;

  const reading = await SensorData.create({ ...données normalisées... });

  if (_io) _io.emit('sensor_data', reading.toObject());

  this._checkTemperature(reading);

  return reading;
}
```

- **Normalisation** : Chaque champ est converti avec `parseFloat`/`parseInt` + vérification `!= null`. Évite les erreurs de type.
- `isShock` : Calculé comme OR entre `data.shock` et `shockDuration > 0` — deux indicateurs complémentaires.
- `_io.emit('sensor_data', ...)` : Pousse chaque lecture en temps réel (pour le graphique du dashboard).

#### Méthode `_checkTemperature(reading)`

```javascript
_checkTemperature(reading) {
  if (!_io || reading.temperature == null) return;
  const alerts = [];
  if (reading.temperature > TEMP_MAX)
    alerts.push({ type: 'TEMP_HIGH', value: reading.temperature, threshold: TEMP_MAX });
  if (reading.temperature < TEMP_MIN)
    alerts.push({ type: 'TEMP_LOW',  value: reading.temperature, threshold: TEMP_MIN });
  if (alerts.length > 0) {
    _io.emit('sensor_alert', { kit_id: reading.kit_id, alerts });
  }
}
```

> Émet un événement `sensor_alert` si la température sort de la plage `[0°C, 40°C]`. Ce check se produit automatiquement à chaque sauvegarde de lecture DHT.

#### Méthode `getStats(colis_id)` — Agrégation MongoDB

```javascript
async getStats(colis_id) {
  const stats = await SensorData.aggregate([
    { $match: { colis_id: colis_id.toUpperCase(), temperature: { $ne: null } } },
    { $group: {
        _id:     '$colis_id',
        tempMin: { $min: '$temperature' },
        tempMax: { $max: '$temperature' },
        tempAvg: { $avg: '$temperature' },
        humAvg:  { $avg: '$humidity' },
        count:   { $sum: 1 },
    }},
  ]);
  return stats[0] || null;
}
```

**Pipeline d'agrégation MongoDB en 2 étapes :**
1. `$match` : Filtre les documents de ce `colis_id` qui ont une température (pas `null`)
2. `$group` : Regroupe tous ces documents en **une seule ligne** et calcule :
   - `$min` / `$max` : Valeurs extrêmes
   - `$avg` : Moyenne
   - `$sum: 1` : Compte le nombre de mesures

---

## 8. Routes API

Les fichiers de routes déclarent **quelle URL déclenche quel contrôleur**.

### 8.1 `routes/kit.routes.js`

```javascript
router.get('/',           ctrl.getAll);     // GET /api/kits
router.get('/free',       ctrl.getFree);    // GET /api/kits/free
router.post('/',          ctrl.create);     // POST /api/kits
router.get('/:kit_id',    ctrl.getOne);     // GET /api/kits/SAHRA001
router.delete('/:kit_id', ctrl.remove);     // DELETE /api/kits/SAHRA001

// Commandes MQTT
router.post('/:kit_id/assign',  ctrl.assign);   // POST /api/kits/SAHRA001/assign
router.post('/:kit_id/deliver', ctrl.deliver);  // POST /api/kits/SAHRA001/deliver
router.post('/:kit_id/reset',   ctrl.reset);    // POST /api/kits/SAHRA001/reset
```

### 8.2 `routes/sensor.routes.js`

```javascript
router.get('/colis/:colis_id',    ctrl.getByColis);
router.get('/kit/:kit_id/latest', ctrl.getLatestByKit);
router.get('/stats/:colis_id',    ctrl.getStats);
router.get('/shocks',             ctrl.getAllShockAlerts);  // ⚠️ Avant /:colis_id !
router.get('/shocks/:colis_id',   ctrl.getShockAlerts);
```

> **Ordre important** : `/shocks` est déclaré **avant** `/shocks/:colis_id`. Express lit les routes dans l'ordre, si c'était inversé, `"shocks"` serait interprété comme un `colis_id`.

---

## 9. Contrôleurs API

Les contrôleurs gèrent les **requêtes HTTP entrantes** : extraient les paramètres, appellent les services, et formatent les réponses JSON.

### 9.1 `controllers/kit.controller.js`

#### Pattern général (tous les handlers)
```javascript
async function getAll(req, res) {
  try {
    res.json({ success: true, data: await KitService.getAll() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}
```
> Pattern try/catch systématique : si le service lance une exception, le contrôleur retourne un JSON d'erreur standardisé.

#### Fonction `create`
```javascript
async function create(req, res) {
  const { kit_id, description } = req.body;
  if (!kit_id) return res.status(400).json({ success: false, message: 'kit_id obligatoire' });
  const kit = await KitService.create(kit_id, description);
  req.app.get('io').emit('kit_added', kit);  // Notifie le dashboard en temps réel
  res.status(201).json({ success: true, data: kit });
}
```
> **`201 Created`** : Code HTTP sémantique pour la création réussie d'une ressource.

#### Fonctions de commande : `assign`, `deliver`, `reset`
```javascript
async function assign(req, res) {
  const { kit_id }    = req.params;   // URL :kit_id
  const { package_id } = req.body;    // Corps JSON
  if (!package_id) return res.status(400)...;
  const ok = sendCommand(kit_id, 'assign', package_id);
  if (!ok) throw new Error('Échec envoi commande MQTT');
  res.json({ success: true, message: `Commande assign envoyée` });
}
```
> Ces handlers ne modifient PAS directement la base. Ils envoient la commande MQTT au kit physique. C'est le kit qui renvoie la confirmation via `sahra/status`, et c'est là que la base est mise à jour.

### 9.2 `controllers/sensor.controller.js`

```javascript
async function getByColis(req, res) {
  const limit = parseInt(req.query.limit) || 100;
  res.json({ success: true, data: await SensorService.getByColis(req.params.colis_id, limit) });
}
```
> `req.query.limit` : Paramètre optionnel de l'URL. Ex: `GET /api/sensors/colis/PKG001?limit=50`

```javascript
async function getAllShockAlerts(req, res) {
  const limit = parseInt(req.query.limit) || 100;
  const data  = await SensorService.getAllShockAlerts(limit);
  res.json({ success: true, count: data.length, data });
}
```
> Retourne aussi le `count` (nombre total) pour que le frontend puisse afficher facilement le badge de comptage.

---

## 10. Code Embarqué ESP32 : `code_pfe.ino`

### 10.1 Configuration et constantes

```c
#define TEST_MODE 1  // Mettre à 0 pour la production
```

| Constante | Mode Test | Mode Production | Rôle |
|---|---|---|---|
| `DHT_INTERVAL` | 10s | 30s | Fréquence d'envoi des données température |
| `MPU_INTERVAL` | 2s | 3s | Fréquence de lecture du capteur de chocs |
| `PING_INTERVAL` | 20s | 60s | Fréquence du keep-alive MQTT |
| `SLEEP_INTERVAL` | 30s | 120s | Délai avant d'entrer en veille profonde |
| `ANOMALY_STAY_MS` | 60s | 180s | Durée de maintien en éveil après un choc |
| `IMPACT_G` | 1.2g | (même) | Seuil de déclenchement de la détection |
| `TILT_THRESHOLD` | 40° | (même) | Angle minimum de rotation pour confirmer |
| `CONFIRM_WINDOW` | 8000ms | (même) | Fenêtre de confirmation après l'impact |
| `STABLE_TIME_MS` | 1500ms | (même) | Durée de stabilité pour finaliser l'alerte |
| `COOLDOWN_MS` | 5000ms | (même) | Temps minimum entre deux alertes consécutives |

### 10.2 Mémoire RTC (Deep Sleep persistance)

```c
RTC_DATA_ATTR unsigned long rtcLastAnomaly  = 0;
RTC_DATA_ATTR unsigned long rtcAnomaly_unix = 0;
RTC_DATA_ATTR bool          rtcHadAnomaly   = false;
```

> L'attribut `RTC_DATA_ATTR` place ces variables dans la **mémoire RTC** (Real-Time Clock) de l'ESP32. Cette zone mémoire minuscule (16 Ko) **survit au Deep Sleep**, contrairement à la RAM principale. Elle permet de mémoriser si un choc avait été détecté avant la mise en veille.

### 10.3 Fonctions de communication bas niveau

#### `sendAT(cmd, expected, timeout)`
```c
bool sendAT(const String& cmd, const String& expected, unsigned long timeout = 5000) {
  flushSerial1();
  Serial1.println(cmd);
  // Attend la réponse pendant `timeout` ms
  // Retourne true si `expected` est trouvé dans la réponse
}
```
> Interface de communication avec le **module SIM808** via le port série 1 (UART). Les modules GSM utilisent le jeu de commandes **AT** (commandes "Attention" développées par Hayes en 1981).

#### `mqttPublish(topic, payload)` — Protocole MQTT à la main
```c
pkt[i++] = 0x30;  // Type de paquet MQTT PUBLISH
// Encodage de la longueur restante (variable length encoding)
// En-tête topic : longueur (2 octets) + topic en ASCII
// Payload directement à la suite
Serial1.println("AT+CIPSEND=" + String(i));
sendRaw(pkt, i);
```
> L'ESP32 **n'a pas de bibliothèque MQTT native** qui fonctionne avec le SIM808. Le code construit manuellement les paquets binaires MQTT v3.1.1 selon la spécification du protocole, puis les envoie via la commande AT `CIPSEND` du SIM808.

### 10.4 Algorithme de détection de choc — `publishMPUIfAnomaly()`

```c
float ax = axRaw / 4096.0f;  // Normalisation ±8g → g (sensibilité MPU6050)
float magnitude = sqrt(ax*ax + ay*ay + az*az);
float delta = fabs(magnitude - prev_mag);  // Variation instantanée
```

> **Pourquoi diviser par 4096 ?** Le MPU6050 configuré en `±8g` a une sensibilité de $4096$ LSB/g (valeurs entières 16 bits). La division convertit en unités de *g*.

**Étape 1 — Détection d'impact :**
```c
if (magnitude > IMPACT_G && !possibleDrop && (now_mpu - lastAnomaly > COOLDOWN_MS)) {
  possibleDrop = true;
  impactTime   = now_mpu;
  prevPitch    = pitch;
  prevRoll     = roll;
}
```
> Déclenché si : magnitude élevée ET pas déjà en détection ET hors cooldown.

**Étape 2 — Confirmation par inclinaison :**
```c
float tiltChange = sqrt(pow(pitch - prevPitch, 2) + pow(roll - prevRoll, 2));
```
> Calcule le changement d'angle en 2D (tangage + roulis) comme une distance euclidienne angulaire.

**Étape 3 — Confirmation par stabilisation :**
```c
bool calme = (magnitude < STABLE_G);
if (calme && stableStart == 0) stableStart = now_mpu;
if (!calme) stableStart = 0;  // Reset si le kit rebondit
bool stableConfirmed = (stableStart > 0 && (now_mpu - stableStart) > STABLE_TIME_MS);
```
> Si le kit continue de bouger, `stableStart` est remis à zéro. La stabilité doit être **continue** pendant 1.5 secondes.

### 10.5 Filtre Complémentaire — `updateOrientation()`

```c
// Angle depuis accéléromètre (précis long terme, bruité court terme)
float accelPitch = atan2(ay, az) * 180.0f / PI;
float accelRoll  = atan2(-ax, az) * 180.0f / PI;

// Vitesse angulaire gyroscope (°/s) — très précis court terme, dérive long terme
float gxDeg = gxRaw / 131.0f;  // Sensibilité gyro ±250°/s = 131 LSB/(°/s)

// Fusion : 98% gyroscope + 2% accéléromètre
pitch = 0.98f * (pitch + gxDeg * dt) + 0.02f * accelPitch;
roll  = 0.98f * (roll  + gyDeg * dt) + 0.02f * accelRoll;
```

**Pourquoi ce filtre ?**
- Gyroscope seul → dérive progressive (quelques minutes = angles faux)
- Accéléromètre seul → très bruité par les vibrations
- Filtre complémentaire → prend le meilleur des deux : précision court terme du gyro + correction long terme de l'accéléromètre

### 10.6 Géocodage inverse — `getVille(lat, lon)`

```c
String url = "http://api-bdc.net/data/reverse-geocode-client?latitude="
             + String(lat, 6) + "&longitude=" + String(lon, 6)
             + "&localityLanguage=fr";
// Connexion HTTP via AT+HTTPINIT, AT+HTTPPARA, AT+HTTPACTION, AT+HTTPREAD
```

> L'ESP32 fait une requête HTTP GET via le SIM808 vers l'API publique `api-bdc.net`, qui convertit des coordonnées GPS en nom de commune. La réponse JSON est analysée manuellement (Arduino n'a pas de parser HTTP natif).

### 10.7 Gestion des commandes MQTT entrant — `processMqttPacket()`

```c
if (payload.indexOf("\"assign\"") != -1) {
  packageId  = ... (extrait du JSON);
  kitActif   = true;
  mqttPublish(MQTT_TOPIC_STATUS, "{\"event\":\"assigned\", ...}");
}

if (payload.indexOf("\"deliver\"") != -1) {
  kitDelivre = true; kitActif = false;
  mqttPublish(MQTT_TOPIC_STATUS, "{\"event\":\"delivered\", ...}");
  esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_ALL);
  esp_deep_sleep_start();  // Veille PERMANENTE — colis livré
}
```

> À la réception de `deliver`, le kit envoie la confirmation de livraison PUIS s'éteint définitivement (veille sans réveil programmé).

### 10.8 Boucle principale — `loop()`

```c
void loop() {
  readSerial1();  // Lit le port GPRS (NMEA GPS + MQTT entrant)

  if (!gpsFixed) {
    // Pas de fix GPS : surveille quand même les chocs
    if (now - dernierSensor > MPU_INTERVAL) publishMPUIfAnomaly();
    return;
  }

  // Avec GPS : routine complète
  if (now - dernierDHT > DHT_INTERVAL)       publishDHT();
  if (now - dernierSensor > MPU_INTERVAL)    publishMPUIfAnomaly();
  if (now - dernierPing > PING_INTERVAL)     mqttPing();

  // Décision de veille
  bool anomalieRecente = (lastAnomaly > 0 && (now - lastAnomaly) < ANOMALY_STAY_MS);
  if (now - lastWakeUp > SLEEP_INTERVAL && !anomalieRecente) {
    enterDeepSleep(120);  // Veille 2 minutes
  }
}
```

**Logique de veille profonde :**
- Toutes les `SLEEP_INTERVAL` (30s test / 120s prod), le kit vérifie s'il peut dormir.
- Si un choc a été détecté depuis moins de `ANOMALY_STAY_MS` (60s test / 180s prod) → **reste éveillé** pour continuer à surveiller.
- Sinon → veille de 120 secondes pour économiser la batterie.

---

## 11. Flux de Données Complet (Scénarios)

### Scénario A : Choc détecté

```
[ESP32] MPU6050 mesure magnitude = 2.1g (> 1.2g)
   │
   ├── Étape 1 : Impact → possibleDrop = true
   ├── Étape 2 : tiltChange = 52° > 40° ✓
   ├── Étape 3 : Stable 1.6s > 1.5s ✓
   │
   └─► is_anomaly = true → Publie sur "sahra/sensor"
         { ax, ay, az, magnitude: 2.1, is_anomaly: true, ... }

[mqtt-bridge.js] Reçoit le message
   │
   ├── SensorService.saveReading(...)         ← Sauvegarde brute
   ├── analyzeShock({ magnitude: 2.1, is_anomaly: true })
   │     └─► severity = 'medium', confirmed = true
   ├── io.emit('sensor_update', { ... })      ← Graphique temps réel
   └── SensorService.saveShockAlert(...)      ← Alerte dédiée
       io.emit('shock_alert', { ... })        ← Notification urgente
```

### Scénario B : Assignation d'un colis

```
[Dashboard] POST /api/kits/SAHRA001/assign  { package_id: "PKG042" }
   │
[kit.controller.js] sendCommand('SAHRA001', 'assign', 'PKG042')
   │
[mqtt-bridge.js] publie sur "sahra/commande"
   │   { kit_id: "sahra001", cmd: "assign", package_id: "PKG042" }
   │
[ESP32] reçoit la commande
   │    packageId = "PKG042", kitActif = true
   └─► publie sur "sahra/status" { event: "assigned", package_id: "PKG042" }

[mqtt-bridge.js] reçoit sur "sahra/status"
   ├── KitService.markOccupied('SAHRA001', 'PKG042') ← Base de données
   └── io.emit('kit_status_update', { kit_id, status: 'occupied' })
```

### Scénario C : Réveil après Deep Sleep

```
[ESP32] esp_deep_sleep_start() — rtcHadAnomaly = true, stocke timestamp

   ... 120 secondes plus tard ...

[ESP32] Réveil timer → setup()
   └── rtcHadAnomaly = true → reconstitue lastAnomaly
       Si l'anomalie a moins de ANOMALY_STAY_MS → reste éveillé
       Sinon → rtcHadAnomaly = false → reprend le cycle normal
```

---

## 12. Tous les Événements Socket.io

| Événement | Direction | Déclencheur | Données transmises |
|---|---|---|---|
| `kit_status_update` | Serveur → Client | Changement d'état d'un kit | `{ kit_id, status, colis_id, lastSeen }` |
| `kit_added` | Serveur → Client | Nouveau kit créé via API | Objet Kit complet |
| `kit_removed` | Serveur → Client | Kit supprimé via API | `{ kit_id }` |
| `dht_update` | Serveur → Client | Nouvelle mesure DHT22 | `{ device, temperature, humidity, ville, timestamp }` |
| `gps_update` | Serveur → Client | Nouvelle position GPS | `{ device, lat, lon, vitesse, ville, timestamp }` |
| `sensor_update` | Serveur → Client | Toute mesure MPU6050 | `{ device, magnitude, is_anomaly, severity, reason }` |
| `sensor_data` | Serveur → Client | Toute lecture sauvegardée | Objet SensorData complet |
| `sensor_alert` | Serveur → Client | Température hors seuil | `{ kit_id, colis_id, alerts: [{type, value, threshold}] }` |
| `shock_alert` | Serveur → Client | Choc confirmé | `{ device, magnitude, severity, reason, ville, timestamp }` |
| `shock_alert_saved` | Serveur → Client | Alerte choc persistée en base | Objet ShockAlert complet |

---

## 13. Tous les Endpoints API

### Kits IoT — `/api/kits`

| Méthode | Route | Corps (Body) | Réponse |
|---|---|---|---|
| `GET` | `/api/kits` | — | Liste de tous les kits |
| `GET` | `/api/kits/free` | — | Kits disponibles (status: free) |
| `GET` | `/api/kits/:kit_id` | — | Un kit spécifique |
| `POST` | `/api/kits` | `{ kit_id, description }` | Kit créé |
| `DELETE` | `/api/kits/:kit_id` | — | `{ deleted: true }` |
| `POST` | `/api/kits/:kit_id/assign` | `{ package_id }` | Commande envoyée au kit |
| `POST` | `/api/kits/:kit_id/deliver` | — | Commande livraison envoyée |
| `POST` | `/api/kits/:kit_id/reset` | — | Commande reset envoyée |

### Capteurs — `/api/sensors`

| Méthode | Route | Query | Réponse |
|---|---|---|---|
| `GET` | `/api/sensors/colis/:colis_id` | `?limit=100` | Historique de télémétrie d'un colis |
| `GET` | `/api/sensors/kit/:kit_id/latest` | — | Dernière mesure d'un kit |
| `GET` | `/api/sensors/stats/:colis_id` | — | Statistiques agrégées (min/max/avg temp) |
| `GET` | `/api/sensors/shocks` | `?limit=100` | Toutes les alertes de choc |
| `GET` | `/api/sensors/shocks/:colis_id` | `?limit=50` | Alertes de choc pour un colis précis |

### Format de réponse standardisé
```json
{
  "success": true,
  "data": { ... },
  "count": 42
}
```
ou en cas d'erreur :
```json
{
  "success": false,
  "message": "Description de l'erreur"
}
```

---

## ✅ Points Essentiels à Mémoriser pour la Soutenance

1. **L'algorithme de choc est en 3 étapes** : Impact (magnitude > 1.2g) → Rotation (tilt > 40°) → Stabilité (calme 1.5s) — tout ça en moins de 8 secondes.
2. **Double validation** : L'Arduino confirme, le serveur double-vérifie par magnitude seule (sécurité réseau).
3. **MQTT via GPRS** : L'ESP32 n'a pas de WiFi — il passe par le réseau mobile (SIM808) et construit les paquets MQTT manuellement.
4. **Deep Sleep** : Le kit se met en veille pour économiser la batterie. La mémoire RTC permet de retrouver l'état après réveil.
5. **Socket.io** : Le serveur pousse les données sans que le frontend demande (pas de polling HTTP).
6. **KitService est le seul maître de l'état des kits** : Ni le kit IoT, ni le contrôleur ne décident directement — tout passe par le service.
7. **Les topics MQTT** : 5 topics (`dht`, `gps`, `sensor`, `status`, `commande`) — chacun avec son format JSON précis.
8. **Filtre complémentaire** : 98% gyroscope + 2% accéléromètre pour calculer l'orientation sans dérive ni bruit.

// server.js — Shiftter IoT Backend v2 (Sans IA)
// ══════════════════════════════════════════════════════════════════════
//  Ordre de démarrage :
//    1. Express + middleware
//    2. Socket.io
//    3. MongoDB
//    4. Routes REST
//    5. MQTT Bridge
//
//  Détection de choc : seuils Arduino uniquement (shock-detector.js)
//  Pas de Groq AI, pas de LSTM, pas de TensorFlow
// ══════════════════════════════════════════════════════════════════════

require('dotenv').config();

process.on('uncaughtException',  (err) => {
  console.error('❌ uncaughtException:', err.message, err.stack);
});
process.on('unhandledRejection', (reason) => {
  console.error('❌ unhandledRejection:', reason);
});

const express    = require('express');
const http       = require('http');
const cors       = require('cors');
const mongoose   = require('mongoose');
const { Server } = require('socket.io');

const { startMqttBridge, sendCommand } = require('./mqtt-bridge');
const kitRoutes                        = require('./routes/kit.routes');
const sensorRoutes                     = require('./routes/sensor.routes');

const app        = express();
const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

app.use(cors({ origin: '*' }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.set('io', io);
app.set('sendCommand', sendCommand);

// ── Socket.io ──────────────────────────────────────────────────────────
io.on('connection', async (socket) => {
  console.log(`📲 Client connecté : ${socket.id}`);

  try {
    const Kit  = require('./models/Kit');
    const kits = await Kit.find().lean();
    kits.forEach(k => socket.emit('kit_status_update', {
      kit_id:   k.kit_id,
      status:   k.status,
      colis_id: k.colis_id,
      lastSeen: k.lastSeen,
    }));
    console.log(`📤 État kits envoyé à ${socket.id} (${kits.length} kit(s))`);
  } catch (e) {
    console.warn('⚠️  Impossible d\'envoyer l\'état initial des kits:', e.message);
  }

  socket.on('disconnect', () => console.log(`📲 Déconnecté : ${socket.id}`));
});

// ── Routes REST ────────────────────────────────────────────────────────
app.use('/api/kits',    kitRoutes);
app.use('/api/sensors', sensorRoutes);

// ── Health check ───────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    status:  'ok',
    service: 'Shiftter IoT Backend v2 — Détection choc par seuils (Sans IA)',
    version: '2.0.0',
    time:    new Date().toISOString(),
    endpoints: {
      kits:        '/api/kits',
      sensors:     '/api/sensors/colis/:colis_id',
      shockAlerts: '/api/sensors/shocks',
      kitShocks:   '/api/sensors/shocks/:colis_id',
    },
  });
});

app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route introuvable : ${req.method} ${req.path}` });
});

app.use((err, req, res, next) => {
  console.error('❌ Erreur globale :', err.message);
  res.status(500).json({ success: false, message: 'Erreur serveur interne' });
});

// ── Démarrage ─────────────────────────────────────────────────────────
const PORT      = process.env.PORT      || 4000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/shiftterdb';

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log('✅ MongoDB connecté :', MONGO_URI);

    httpServer.listen(PORT, () => {
      console.log('═══════════════════════════════════════════════════════');
      console.log(`🚀 Shiftter Backend v2 démarré — port ${PORT}`);
      console.log('═══════════════════════════════════════════════════════');
      console.log(`📡 Socket.io actif`);
      console.log(`🔍 Détection choc : seuils Arduino (SANS IA)`);
      console.log(`🏠 API : http://localhost:${PORT}/`);
      console.log(`📊 Alertes choc : http://localhost:${PORT}/api/sensors/shocks`);
      console.log('═══════════════════════════════════════════════════════');

      startMqttBridge(io);
    });

    httpServer.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`\n❌ Port ${PORT} déjà utilisé !`);
        console.error(`   → Exécute : Stop-Process -Name node -Force`);
        console.error(`   → Puis relance : npm run dev\n`);
      } else {
        console.error('❌ Erreur serveur:', err.message);
      }
      process.exit(1);
    });
  })
  .catch((err) => {
    console.error('❌ MongoDB erreur de connexion :', err.message);
    process.exit(1);
  });

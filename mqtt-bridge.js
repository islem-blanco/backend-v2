// mqtt-bridge.js
// ══════════════════════════════════════════════════════════════════════
//  Pont MQTT — reçoit les données du kit IoT et les dispatche.
//  VERSION SANS IA : pas de Groq, pas de LSTM, pas de TensorFlow.
//
//  UPLINK (kit → backend) :
//    sahra/dht      → { temperature, humidity, device, ville, package_id }
//    sahra/gps      → { lat, lon, vitesse, ville, date, heure, device }
//    sahra/sensor   → { ax, ay, az, magnitude, delta_magnitude,
//                        duration_ms, is_anomaly, device, ville, package_id }
//    sahra/status   → { device, event, package_id, timestamp }
//    sahra/commande → { cmd, package_id, kit_id }
//
//  Détection de choc : shock-detector.js (seuils uniquement)
// ══════════════════════════════════════════════════════════════════════

const mqtt = require('mqtt');
const KitService = require('./services/KitService');
const SensorService = require('./services/SensorService');
const { analyzeShock, resetCooldown } = require('./shock-detector');

const BROKER = process.env.MQTT_BROKER || 'mqtt://broker.hivemq.com:1883';

const TOPICS = {
  DHT: 'sahra/dht',
  GPS: 'sahra/gps',
  SENSOR: 'sahra/sensor',
  STATUS: 'sahra/status',
  CMD: 'sahra/commande',
};

let mqttClient = null;

// ── Enrichissement : retrouver colis_id si absent du payload Arduino ───
async function resolveColisId(data) {
  let pkg = data.package_id || data.colis_id || null;
  if (!pkg || pkg === '' || pkg === 'non_assigné') {
    const kit_id = (data.device || data.kit_id || 'SAHRA001').toUpperCase();
    try {
      const kit = await KitService.getById(kit_id);
      if (kit && kit.status === 'occupied') return kit.colis_id;
    } catch (_) { }
  }
  return pkg;
}

// ─────────────────────────────────────────────────────────────────────
//  startMqttBridge(io)
// ─────────────────────────────────────────────────────────────────────
async function startMqttBridge(io) {
  SensorService.init(io);

  mqttClient = mqtt.connect(BROKER, {
    clientId: `shiftter_v2_${Date.now()}`,
    clean: true,
    reconnectPeriod: 5000,
    connectTimeout: 30000,
  });

  mqttClient.on('connect', () => {
    console.log(`✅ MQTT Bridge connecté → ${BROKER}`);
    Object.values(TOPICS).forEach(topic => {
      mqttClient.subscribe(topic, { qos: 1 }, (err) => {
        if (err) console.error(`❌ Subscribe [${topic}]:`, err.message);
        else console.log(`📡 Souscrit: ${topic}`);
      });
    });
  });

  mqttClient.on('message', async (topic, message) => {
    let data;
    try {
      data = JSON.parse(message.toString());
    } catch (e) {
      console.warn(`⚠️  MQTT parse error [${topic}]:`, e.message);
      return;
    }

    const kit_id = (data.device || data.kit_id || 'SAHRA001').toUpperCase();
    const colis_id = await resolveColisId(data);

    try {
      // ── DHT22 : température + humidité ─────────────────────────────
      if (topic === TOPICS.DHT) {
        await SensorService.saveReading({
          kit_id, colis_id,
          temperature: data.temperature,
          humidity: data.humidity,
          ville: data.ville || null,
        });

        io.emit('dht_update', {
          device: kit_id,
          temperature: data.temperature,
          humidity: data.humidity,
          package_id: colis_id,
          ville: data.ville || null,
          timestamp: Date.now(),
        });

        console.log(`🌡️  DHT T=${data.temperature}°C H=${data.humidity}% — kit=${kit_id} colis=${colis_id || 'none'}`);
      }

      // ── GPS ────────────────────────────────────────────────────────
      else if (topic === TOPICS.GPS) {
        await SensorService.saveReading({
          kit_id, colis_id,
          lat: parseFloat(data.lat),
          lon: parseFloat(data.lon),
          vitesse: parseFloat(data.vitesse || 0),
          ville: data.ville || null,
        });

        io.emit('gps_update', {
          device: kit_id,
          lat: data.lat,
          lon: data.lon,
          vitesse: data.vitesse,
          ville: data.ville,
          package_id: colis_id,
          timestamp: Date.now(),
        });

        console.log(`📍 GPS lat=${data.lat} lon=${data.lon} ville=${data.ville || '?'} — colis=${colis_id || 'none'}`);
      }

      // ── MPU6050 : choc / vibration ─────────────────────────────────
      else if (topic === TOPICS.SENSOR) {
        // 1. Sauvegarde brute de la lecture
        await SensorService.saveReading({
          kit_id, colis_id,
          magnitude: data.magnitude,
          shock_duration: data.duration_ms,
          ax: data.ax,
          ay: data.ay,
          az: data.az,
          shock: Boolean(data.is_anomaly) || data.magnitude > 1.2,
          ville: data.ville || null,
        });

        // 2. Analyse de choc par seuils (SANS IA)
        const result = analyzeShock({ ...data, device: kit_id });

        // 3. Émettre la mise à jour capteur en temps réel
        io.emit('sensor_update', {
          device: kit_id,
          package_id: colis_id,
          magnitude: data.magnitude,
          ax: data.ax,
          ay: data.ay,
          az: data.az,
          is_anomaly: result.is_anomaly,
          severity: result.severity,
          reason: result.reason,
          timestamp: Date.now(),
        });

        // 4. Si choc confirmé → sauvegarder l'alerte + émettre l'événement
        if (result.is_anomaly) {
          await SensorService.saveShockAlert({
            kit_id,
            colis_id,
            magnitude: data.magnitude,
            delta_magnitude: data.delta_magnitude,
            ax: data.ax,
            ay: data.ay,
            az: data.az,
            confirmed_by_arduino: result.confirmed_by_arduino,
            confirmed_by_server: result.confirmed_by_server,
            severity: result.severity,
            reason: result.reason,
            ville: data.ville || null,
          });

          io.emit('shock_alert', {
            device: kit_id,
            package_id: colis_id,
            magnitude: data.magnitude,
            severity: result.severity,
            reason: result.reason,
            ville: data.ville || null,
            timestamp: Date.now(),
          });
        }

        if (result.is_anomaly) {
          console.log(`\n${'='.repeat(60)}`);
          console.log(`🚨 CHOC DÉTECTÉ — kit=${kit_id} colis=${colis_id || 'none'}`);
          console.log(`   mag=${data.magnitude}g | severity=${result.severity}`);
          console.log(`   arduino=${data.is_anomaly} | raison: ${result.reason}`);
          console.log(`${'='.repeat(60)}\n`);
        } else {
          console.log(`📳 MPU mag=${data.magnitude}g dur=${data.duration_ms || 0}ms anomaly=false (${result.reason})`);
        }
      }

      // ── Statut kit (lifecycle) ─────────────────────────────────────
      else if (topic === TOPICS.STATUS) {
        const event = data.event || '';

        if (event === 'heartbeat') {
          await KitService.heartbeat(kit_id);
          return;
        }

        console.log(`📬 STATUS event=${event} kit=${kit_id}`);

        if (event === 'assigned') {
          await KitService.markOccupied(kit_id, colis_id);
          io.emit('kit_status_update', { kit_id, status: 'occupied', colis_id });
        }

        if (event === 'delivered' || event === 'free') {
          await KitService.markFree(kit_id);
          resetCooldown(kit_id);
          io.emit('kit_status_update', { kit_id, status: 'free' });
        }
      }

      // ── Commandes (synchronisation depuis dashboard) ───────────────
      else if (topic === TOPICS.CMD) {
        const { cmd, package_id: pkg } = data;
        const target = (data.kit_id || kit_id).toUpperCase();

        if (cmd === 'assign') {
          await KitService.markOccupied(target, pkg);
          io.emit('kit_status_update', { kit_id: target, status: 'occupied', colis_id: pkg });
          console.log(`📡 [Sync CMD] assign → ${target} (colis: ${pkg})`);
        } else if (cmd === 'deliver' || cmd === 'reset') {
          await KitService.markFree(target);
          resetCooldown(target);
          io.emit('kit_status_update', { kit_id: target, status: 'free' });
          console.log(`📡 [Sync CMD] ${cmd} → ${target}`);
        }
      }

    } catch (e) {
      console.error(`❌ Handler [${topic}]:`, e.message);
    }
  });

  mqttClient.on('error', e => console.error('❌ MQTT:', e.message));
  mqttClient.on('reconnect', () => console.log('🔄 MQTT reconnexion…'));
  mqttClient.on('offline', () => console.warn('📵 MQTT hors ligne'));
  mqttClient.on('close', () => console.warn('🔌 MQTT connexion fermée'));

  return mqttClient;
}

// ─────────────────────────────────────────────────────────────────────
//  sendCommand — envoie une commande au kit via MQTT
//  cmd: 'assign' | 'deliver' | 'reset'
// ─────────────────────────────────────────────────────────────────────
function sendCommand(kit_id, cmd, package_id = '') {
  if (!mqttClient || !mqttClient.connected) {
    console.error('❌ MQTT non connecté, impossible d\'envoyer la commande');
    return false;
  }
  const payload = { kit_id: kit_id.toLowerCase(), cmd, package_id };
  mqttClient.publish(TOPICS.CMD, JSON.stringify(payload), { qos: 0 });
  console.log(`📤 Commande [${cmd}] → kit ${kit_id} (colis: ${package_id})`);
  return true;
}

module.exports = { startMqttBridge, sendCommand };

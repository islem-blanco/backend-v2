// services/SensorService.js
// ══════════════════════════════════════════════════════════════════════
//  Stockage des données capteurs + alertes de choc.
//  Pas d'IA — la détection est faite dans shock-detector.js
// ══════════════════════════════════════════════════════════════════════

const SensorData = require('../models/SensorData');
const ShockAlert = require('../models/ShockAlert');

const TEMP_MAX = 40;  // °C
const TEMP_MIN = 0;   // °C

let _io = null;

class SensorService {

  init(ioInstance) {
    _io = ioInstance;
  }

  // ════════════════════════════════════════════════════════════════
  //  saveReading — persiste une lecture capteur en base
  // ════════════════════════════════════════════════════════════════
  async saveReading(data) {
    const kit_id   = (data.kit_id || '').toUpperCase();
    const colis_id = data.colis_id || null;

    if (!kit_id) throw new Error('kit_id manquant');

    const shockDuration = data.shock_duration != null
      ? parseInt(data.shock_duration)
      : data.duration_ms != null ? parseInt(data.duration_ms) : 0;

    const isShock = Boolean(data.shock) || shockDuration > 0;

    const reading = await SensorData.create({
      kit_id,
      colis_id,
      temperature:    data.temperature    != null ? parseFloat(data.temperature)    : null,
      humidity:       data.humidity       != null ? parseFloat(data.humidity)       : null,
      lat:            data.lat            != null ? parseFloat(data.lat)            : null,
      lon:            data.lon            != null ? parseFloat(data.lon)            : null,
      vitesse:        data.vitesse        != null ? parseFloat(data.vitesse)        : null,
      ville:          data.ville          || null,
      shock:          isShock,
      magnitude:      data.magnitude      != null ? parseFloat(data.magnitude)      : null,
      shock_duration: shockDuration,
      ax:             data.ax             != null ? parseFloat(data.ax)             : null,
      ay:             data.ay             != null ? parseFloat(data.ay)             : null,
      az:             data.az             != null ? parseFloat(data.az)             : null,
      receivedAt:     new Date(),
    });

    if (_io) _io.emit('sensor_data', reading.toObject());

    this._checkTemperature(reading);

    return reading;
  }

  // ════════════════════════════════════════════════════════════════
  //  saveShockAlert — persiste une alerte de choc confirmée
  // ════════════════════════════════════════════════════════════════
  async saveShockAlert(data) {
    const kit_id   = (data.kit_id || 'SAHRA001').toUpperCase();
    const colis_id = data.colis_id || null;

    const alert = await ShockAlert.create({
      kit_id,
      colis_id,
      magnitude:            parseFloat(data.magnitude || 0),
      delta_magnitude:      data.delta_magnitude != null ? parseFloat(data.delta_magnitude) : null,
      ax:                   data.ax != null ? parseFloat(data.ax) : null,
      ay:                   data.ay != null ? parseFloat(data.ay) : null,
      az:                   data.az != null ? parseFloat(data.az) : null,
      confirmed_by_arduino: Boolean(data.confirmed_by_arduino),
      confirmed_by_server:  Boolean(data.confirmed_by_server),
      severity:             data.severity || 'low',
      reason:               data.reason   || '',
      ville:                data.ville    || null,
      receivedAt:           new Date(),
    });

    if (_io) _io.emit('shock_alert_saved', alert.toObject());

    console.log(`💾 [SensorService] Alerte choc — kit=${kit_id} colis=${colis_id} sévérité=${data.severity}`);
    return alert;
  }

  // ── Vérification température ──────────────────────────────────
  _checkTemperature(reading) {
    if (!_io || reading.temperature == null) return;
    const alerts = [];
    if (reading.temperature > TEMP_MAX)
      alerts.push({ type: 'TEMP_HIGH', value: reading.temperature, threshold: TEMP_MAX });
    if (reading.temperature < TEMP_MIN)
      alerts.push({ type: 'TEMP_LOW',  value: reading.temperature, threshold: TEMP_MIN });
    if (alerts.length > 0) {
      _io.emit('sensor_alert', { kit_id: reading.kit_id, colis_id: reading.colis_id, alerts });
      console.warn(`🌡️  TEMP ANOMALIE [${reading.kit_id}]`, alerts);
    }
  }

  // ── Requêtes ──────────────────────────────────────────────────

  async getByColis(colis_id, limit = 100) {
    return SensorData.find({ colis_id: colis_id.toUpperCase() })
      .sort({ receivedAt: -1 })
      .limit(limit);
  }

  async getLatestByKit(kit_id) {
    return SensorData.findOne({ kit_id: kit_id.toUpperCase() })
      .sort({ receivedAt: -1 });
  }

  async getStats(colis_id) {
    const stats = await SensorData.aggregate([
      { $match: { colis_id: colis_id.toUpperCase(), temperature: { $ne: null } } },
      { $group: {
          _id:     '$colis_id',
          tempMin: { $min: '$temperature' },
          tempMax: { $max: '$temperature' },
          tempAvg: { $avg: '$temperature' },
          humAvg:  { $avg: '$humidity'    },
          count:   { $sum: 1 },
      }},
    ]);
    return stats[0] || null;
  }

  async getShockAlerts(colis_id, limit = 50) {
    return ShockAlert.find({ colis_id: colis_id.toUpperCase() })
      .sort({ receivedAt: -1 })
      .limit(limit);
  }

  async getAllShockAlerts(limit = 100) {
    return ShockAlert.find()
      .sort({ receivedAt: -1 })
      .limit(limit);
  }
}

module.exports = new SensorService();

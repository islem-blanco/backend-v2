// controllers/sensor.controller.js
const SensorService = require('../services/SensorService');

async function getByColis(req, res) {
  try {
    const limit = parseInt(req.query.limit) || 100;
    res.json({ success: true, data: await SensorService.getByColis(req.params.colis_id, limit) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

async function getLatestByKit(req, res) {
  try {
    const data = await SensorService.getLatestByKit(req.params.kit_id);
    if (!data) return res.status(404).json({ success: false, message: 'Aucune donnée disponible' });
    res.json({ success: true, data });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

async function getStats(req, res) {
  try {
    const stats = await SensorService.getStats(req.params.colis_id);
    if (!stats) return res.status(404).json({ success: false, message: 'Aucune donnée pour ce colis' });
    res.json({ success: true, data: stats });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

// GET /api/sensors/shocks/:colis_id — alertes choc pour un colis
async function getShockAlerts(req, res) {
  try {
    const limit = parseInt(req.query.limit) || 50;
    res.json({ success: true, data: await SensorService.getShockAlerts(req.params.colis_id, limit) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

// GET /api/sensors/shocks — toutes les alertes choc
async function getAllShockAlerts(req, res) {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const data  = await SensorService.getAllShockAlerts(limit);
    res.json({ success: true, count: data.length, data });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

module.exports = { getByColis, getLatestByKit, getStats, getShockAlerts, getAllShockAlerts };

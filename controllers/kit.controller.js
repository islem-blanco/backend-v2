// controllers/kit.controller.js
const KitService      = require('../services/KitService');
const { sendCommand } = require('../mqtt-bridge');

async function getAll(req, res) {
  try {
    res.json({ success: true, data: await KitService.getAll() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

async function getFree(req, res) {
  try {
    res.json({ success: true, data: await KitService.getFree() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

async function getOne(req, res) {
  try {
    res.json({ success: true, data: await KitService.getById(req.params.kit_id) });
  } catch (e) {
    res.status(404).json({ success: false, message: e.message });
  }
}

async function create(req, res) {
  try {
    const { kit_id, description } = req.body;
    if (!kit_id) return res.status(400).json({ success: false, message: 'kit_id obligatoire' });
    const kit = await KitService.create(kit_id, description);
    req.app.get('io').emit('kit_added', kit);
    res.status(201).json({ success: true, data: kit });
  } catch (e) {
    res.status(400).json({ success: false, message: e.message });
  }
}

async function remove(req, res) {
  try {
    const result = await KitService.delete(req.params.kit_id);
    req.app.get('io').emit('kit_removed', { kit_id: req.params.kit_id.toUpperCase() });
    res.json({ success: true, data: result });
  } catch (e) {
    res.status(400).json({ success: false, message: e.message });
  }
}

async function assign(req, res) {
  try {
    const { kit_id }    = req.params;
    const { package_id } = req.body;
    if (!package_id) return res.status(400).json({ success: false, message: 'package_id obligatoire' });
    const ok = sendCommand(kit_id, 'assign', package_id);
    if (!ok) throw new Error('Échec envoi commande MQTT');
    res.json({ success: true, message: `Commande assign envoyée au kit ${kit_id}` });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

async function deliver(req, res) {
  try {
    const ok = sendCommand(req.params.kit_id, 'deliver');
    if (!ok) throw new Error('Échec envoi commande MQTT');
    res.json({ success: true, message: `Commande deliver envoyée au kit ${req.params.kit_id}` });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

async function reset(req, res) {
  try {
    const ok = sendCommand(req.params.kit_id, 'reset');
    if (!ok) throw new Error('Échec envoi commande MQTT');
    res.json({ success: true, message: `Commande reset envoyée au kit ${req.params.kit_id}` });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
}

module.exports = { getAll, getFree, getOne, create, remove, assign, deliver, reset };

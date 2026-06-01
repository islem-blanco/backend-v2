// routes/sensor.routes.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/sensor.controller');

router.get('/colis/:colis_id',     ctrl.getByColis);
router.get('/kit/:kit_id/latest',  ctrl.getLatestByKit);
router.get('/stats/:colis_id',     ctrl.getStats);
router.get('/shocks',              ctrl.getAllShockAlerts);   // ← avant /:colis_id
router.get('/shocks/:colis_id',    ctrl.getShockAlerts);

module.exports = router;

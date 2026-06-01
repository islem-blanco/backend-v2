// routes/kit.routes.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/kit.controller');

router.get('/',           ctrl.getAll);
router.get('/free',       ctrl.getFree);
router.post('/',          ctrl.create);
router.get('/:kit_id',    ctrl.getOne);
router.delete('/:kit_id', ctrl.remove);

// Commandes MQTT
router.post('/:kit_id/assign',  ctrl.assign);
router.post('/:kit_id/deliver', ctrl.deliver);
router.post('/:kit_id/reset',   ctrl.reset);

module.exports = router;

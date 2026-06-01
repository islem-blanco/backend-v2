// models/ShockAlert.js
// ══════════════════════════════════════════════════════
//  Alerte de choc confirmée — remplace AIAlert.js
//  La détection est faite par seuils (SANS IA)
//
//  Un choc est confirmé si :
//    - Arduino envoie is_anomaly: true  (impact + tilt + stabilité)
//    - OU magnitude > SHOCK_MAGNITUDE_THRESHOLD côté serveur
// ══════════════════════════════════════════════════════

const mongoose = require('mongoose');

const shockAlertSchema = new mongoose.Schema(
  {
    kit_id:   { type: String, required: true, uppercase: true },
    colis_id: { type: String, default: null, set: v => v ? v.toUpperCase() : null },

    // ── Données brutes au moment du choc ───────────────
    magnitude:       { type: Number, required: true },
    delta_magnitude: { type: Number, default: null  },
    ax: { type: Number, default: null },
    ay: { type: Number, default: null },
    az: { type: Number, default: null },

    // ── Source de la confirmation ───────────────────────
    confirmed_by_arduino: { type: Boolean, default: false },
    confirmed_by_server:  { type: Boolean, default: false },

    // ── Sévérité calculée par le serveur ───────────────
    severity: { type: String, default: 'low' },  // 'low' | 'medium' | 'high'
    reason:   { type: String, default: '' },

    ville:      { type: String, default: null },
    receivedAt: { type: Date,   default: Date.now },
  },
  { timestamps: false }
);

module.exports = mongoose.model('ShockAlert', shockAlertSchema);

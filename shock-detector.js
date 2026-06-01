// shock-detector.js
// ══════════════════════════════════════════════════════════════════════
//  Détection de choc par seuils — SANS IA (pas de Groq, pas de LSTM)
//
//  Logique miroir des constantes Arduino :
//    IMPACT_G       = 1.2 g  → seuil pour déclencher la détection
//    TILT_THRESHOLD = 40°    → calculé sur Arduino (pas ici)
//    CONFIRM_WINDOW = 8000ms → calculé sur Arduino (pas ici)
//    STABLE_TIME_MS = 1500ms → calculé sur Arduino (pas ici)
//    COOLDOWN_MS    = 5000ms → appliqué côté serveur aussi
//
//  Le champ `is_anomaly` dans le payload MQTT est calculé sur l'Arduino
//  après confirmation en 3 étapes (impact + tilt + stabilité).
//  Le serveur fait un double-check par magnitude uniquement.
// ══════════════════════════════════════════════════════════════════════

const SHOCK_MAG      = parseFloat(process.env.SHOCK_MAGNITUDE_THRESHOLD || '1.2');
const SHOCK_COOLDOWN = 0; // Arduino gère déjà son propre cooldown (COOLDOWN_MS=5000ms)

// Cooldown par device — évite les doublons en cas de rafale MQTT
const lastAlertPerDevice = {};

/**
 * Analyse une lecture MPU6050 reçue depuis le topic `sahra/sensor`.
 *
 * @param {object}  data
 * @param {number}  data.magnitude    Norme du vecteur accélération (en g)
 * @param {boolean} data.is_anomaly   Confirmation Arduino (3 étapes)
 * @param {string}  data.device       ID du device (ex: 'sahra001')
 *
 * @returns {{
 *   is_anomaly:            boolean,
 *   confirmed_by_arduino:  boolean,
 *   confirmed_by_server:   boolean,
 *   severity:              'none'|'low'|'medium'|'high',
 *   reason:                string
 * }}
 */
function analyzeShock(data) {
  const magnitude  = parseFloat(data.magnitude  || 0);
  const is_anomaly = Boolean(data.is_anomaly);
  const device     = (data.device || 'SAHRA001').toUpperCase();

  const now        = Date.now();
  const last       = lastAlertPerDevice[device] || 0;
  const inCooldown = SHOCK_COOLDOWN > 0 && (now - last) < SHOCK_COOLDOWN;

  // ── Double-check serveur (magnitude seule) ──────────────
  const serverDetected = magnitude > SHOCK_MAG && !inCooldown;

  // ── Décision finale : priorité absolue à la confirmation Arduino ──
  const confirmed = is_anomaly || (serverDetected && !inCooldown);

  if (confirmed) {
    lastAlertPerDevice[device] = now;

    let severity = 'low';
    if      (magnitude > 3.0) severity = 'high';
    else if (magnitude > 1.8) severity = 'medium';

    const reason = is_anomaly
      ? `Choc confirmé par Arduino — impact + rotation + stabilité (mag=${magnitude.toFixed(2)}g)`
      : `Magnitude ${magnitude.toFixed(2)}g > seuil serveur ${SHOCK_MAG}g`;

    console.log(`🚨 [ShockDetector] ${device} → ${reason} (sévérité: ${severity})`);

    return {
      is_anomaly:           true,
      confirmed_by_arduino: is_anomaly,
      confirmed_by_server:  serverDetected,
      severity,
      reason,
    };
  }

  const reason = inCooldown
    ? `Cooldown actif — ${Math.round((SHOCK_COOLDOWN - (now - last)) / 1000)}s restantes`
    : `Normal (mag=${magnitude.toFixed(2)}g ≤ seuil ${SHOCK_MAG}g)`;

  return {
    is_anomaly:           false,
    confirmed_by_arduino: false,
    confirmed_by_server:  false,
    severity: 'none',
    reason,
  };
}

/**
 * Réinitialise le cooldown d'un device (ex: après livraison confirmée)
 * @param {string} device
 */
function resetCooldown(device) {
  delete lastAlertPerDevice[(device || 'SAHRA001').toUpperCase()];
}

module.exports = { analyzeShock, resetCooldown };

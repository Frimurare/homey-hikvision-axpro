'use strict';

/**
 * Turn a control error into a message the user can act on, in the user's
 * language. Panel details stay in the app log ([cmd] lines), not the popup.
 *
 * `__` is Homey's translate function (this.homey.__). Placeholders in
 * locales/*.json use Homey's own syntax, __name__. They are filled here as
 * well, so the message is complete whether or not the runtime substitutes
 * them (1.8.1 shipped {{name}}, which Homey never replaces: field report
 * 2026-10-30 showed the raw placeholders).
 */
function fill(str, tokens) {
  return String(str).replace(/__([a-zA-Z0-9_]+?)__/g, (m, k) => (
    Object.prototype.hasOwnProperty.call(tokens || {}, k) ? String(tokens[k]) : m));
}

function userError(e, __) {
  const t = (key, tokens) => {
    let s;
    try { s = __(key, tokens); } catch (err) { s = null; }
    return (s && s !== key) ? fill(s, tokens) : null;
  };
  const modeName = (m) => String(m || 'unknown').split('/')
    .map((x) => t(`errors.mode_${x}`) || x).join(' / ');
  const areaName = (a) => (a === '*' ? (t('errors.system') || 'system') : a);
  const code = e && e.code;
  let msg = null;
  if (code === 'SIREN_NOT_SUPPORTED') {
    msg = t('errors.siren_not_supported');
  } else if (code === 'AREA_STATE') {
    msg = t('errors.area_state', { area: areaName(e.area), current: modeName(e.current), want: modeName(e.want) });
  } else if (code === 'ARM_BLOCKED' || code === 'SWITCH_FAILED_RESTORED' || code === 'SWITCH_FAILED_DISARMED'
             || code === 'ARM_REFUSED') {
    const zones = (e.zones || []).map((z) => `'${z.name}' (${t(`errors.zone_${z.why}`) || z.why})`).join(', ');
    const tokens = { area: areaName(e.area), current: modeName(e.current), want: modeName(e.want), zones };
    if (code === 'ARM_BLOCKED') msg = t('errors.arm_blocked', tokens);
    else if (code === 'ARM_REFUSED') {
      const fromArmed = e.current === 'stay' || e.current === 'away';
      msg = t(fromArmed ? 'errors.arm_refused_switch' : 'errors.arm_refused', tokens);
    } else {
      msg = t(code === 'SWITCH_FAILED_RESTORED' ? 'errors.switch_failed_restored' : 'errors.switch_failed_disarmed', tokens);
      if (msg && zones) {
        const z = t('errors.arm_blocked_short', tokens);
        if (z) msg = `${msg} ${z}`;
      }
    }
  }
  if (!msg) return e;
  const out = new Error(msg);
  out.code = code; out.cause = e;
  return out;
}

module.exports = { userError, fill };

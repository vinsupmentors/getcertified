// Central severity model for proctoring violations. Higher = more serious.
// Used both to tag each violation row at insert time, and to roll up a
// per-student "risk score" for the admin to triage quickly instead of
// reading a flat chronological log.
const SEVERITY = {
  tab_switched: 2,
  face_missing: 2,
  voice_detected: 2,
  page_closed: 3,
  multiple_people: 4,
  phone_detected: 4,
  camera_denied: 3,
  camera_interrupted: 3,
  camera_black_feed: 3,
  secondary_device_disconnected: 2,
};
const DEFAULT_SEVERITY = 1;

function severityFor(eventType) {
  return SEVERITY[eventType] ?? DEFAULT_SEVERITY;
}

function riskLabel(score) {
  if (score >= 10) return 'high';
  if (score >= 4) return 'medium';
  if (score > 0) return 'low';
  return 'none';
}

module.exports = { severityFor, riskLabel };

'use strict';

// Single canonical backend status logic:
// Priority: excluded > mastered > active
const STATUS_PRIORITY = ['excluded', 'mastered', 'active'];

function isExcludedRecord(rec) {
  if (!rec || typeof rec !== 'object') return false;
  if (rec.excluded === true || rec.dismissed === true || rec.skip_training === true) return true;
  if (rec.status === 'excluded' || rec.status === 'dismissed') return true;
  const reasons = Array.isArray(rec.reasons) ? rec.reasons : [];
  return reasons.some(r => r === 'training_excluded' || r === 'excluded' || r === 'dismissed');
}

function unifiedStatusForRecord(rec) {
  if (isExcludedRecord(rec)) return 'excluded';
  if (rec && rec.status === 'mastered') return 'mastered';
  return 'active';
}

function isMasteredRecord(rec) {
  return unifiedStatusForRecord(rec) === 'mastered';
}

function isActiveRecord(rec) {
  return unifiedStatusForRecord(rec) === 'active';
}

module.exports = {
  STATUS_PRIORITY,
  isExcludedRecord,
  unifiedStatusForRecord,
  isMasteredRecord,
  isActiveRecord,
};

const { stableId } = require('./cards');
const { isDate, shiftDate } = require('./date');
const { read, write } = require('./storage');

const DAILY = 'mini_v13:ratedDays';
const ONBOARDING = 'mini_v13:onboardingSeen';
const TARGETS = { owner: 30, learner: 20 };

function history(schedules = {}) {
  const saved = read(DAILY, {});
  const days = {};
  for (const [day, ids] of Object.entries(saved)) {
    if (isDate(day) && Array.isArray(ids) && ids.length) days[day] = new Set(ids);
  }
  // Older versions only retain the last scoring date of each scheduled card.
  for (const [id, { last }] of Object.entries(schedules)) {
    if (!isDate(last)) continue;
    if (!days[last]) days[last] = new Set();
    days[last].add(id);
  }
  return days;
}

function record(card, today, schedules) {
  const days = history(schedules);
  const id = card.id || stableId(card.kind, card.front + '\n' + card.back);
  if (!days[today]) days[today] = new Set();
  days[today].add(id);
  const saved = {};
  for (const [day, ids] of Object.entries(days)) saved[day] = Array.from(ids);
  write(DAILY, saved);
}

function progress(days, today, owner) {
  const target = owner ? TARGETS.owner : TARGETS.learner;
  const rated = days[today] ? days[today].size : 0;
  const activeDays = Object.keys(days).filter(day => day <= today && days[day].size);
  const cards = new Set();
  for (const day of activeDays) days[day].forEach(id => cards.add(id));
  let streak = 0;
  for (let day = today; days[day] && days[day].size; day = shiftDate(day, -1)) streak++;
  return {
    target, rated, remaining: Math.max(0, target - rated), percent: Math.min(100, rated * 100 / target),
    streak, studyDays: activeDays.length, uniqueCards: cards.size
  };
}

function onboardingSeen() { return read(ONBOARDING, false); }
function dismissOnboarding() { write(ONBOARDING, true); }

module.exports = { history, record, progress, onboardingSeen, dismissOnboarding };

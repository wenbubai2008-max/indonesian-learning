const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID || !process.env.OWNER_OPENID || OPENID !== process.env.OWNER_OPENID) return { ok: false };

  try {
    const { data } = await cloud.database().collection('private').doc('profile').get();
    if (!data || !Array.isArray(data.focus_words)) return { ok: false };
    const { taught_total, confirmed_mastered, needs_reinforcement, mastery_percent, source_updated_at } = data;
    const focus_words = data.focus_words.slice(0, 200).map(({ word, cn, score, signals }) => ({ word, cn, score, signals }));
    return { ok: true, profile: {
      taught_total, confirmed_mastered, needs_reinforcement, mastery_percent, source_updated_at, focus_words
    } };
  } catch (_) {
    return { ok: false };
  }
};

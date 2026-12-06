const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  return { isOwner: Boolean(OPENID && process.env.OWNER_OPENID && OPENID === process.env.OWNER_OPENID) };
};

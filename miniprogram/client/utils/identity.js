async function cloudResult(api, name, timeout = 3000) {
  let timer;
  try {
    if (!api.cloud || typeof api.cloud.callFunction !== 'function') return null;
    const deadline = new Promise(resolve => { timer = setTimeout(() => resolve(null), timeout); });
    const request = api.cloud.callFunction({ name, data: {} });
    const response = await Promise.race([request, deadline]);
    return response && response.result || null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function isDevelopment(api) {
  try {
    return api.getAccountInfoSync().miniProgram.envVersion === 'develop';
  } catch (_) {
    return false;
  }
}

async function checkIdentity(api, timeout) {
  const result = await cloudResult(api, 'identity', timeout);
  return Boolean(result && result.isOwner === true);
}

module.exports = { cloudResult, checkIdentity, isDevelopment };

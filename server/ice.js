import { createHmac } from 'node:crypto';

/** ICE servers for one call. TURN passwords are short-lived (coturn `use-auth-secret`). */
export function iceServers(env = process.env, now = Date.now()) {
  const list = [{ urls: (env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',') }];
  if (env.TURN_URLS && env.TURN_SECRET) {
    const username = `${Math.floor(now / 1000) + 12 * 3600}:oriel`;
    const credential = createHmac('sha1', env.TURN_SECRET).update(username).digest('base64');
    list.push({ urls: env.TURN_URLS.split(','), username, credential });
  }
  return list;
}

import { generateVAPIDKeys } from 'web-push';
import { valueOnce } from '../db/push.js';

// Our push keys (VAPID). Browsers tie a subscription to them, so they must never change:
// they are made once and kept in the database. Railway variables win, if they are set.
let keys = null;

export async function pushKeys() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  if (publicKey && privateKey) return { publicKey, privateKey };
  keys ??= await valueOnce('vapid', generateVAPIDKeys);
  return keys;
}

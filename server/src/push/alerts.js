import { sendNotification } from 'web-push';
import { config } from '../config.js';
import { chaseText, teamName } from '../cricket/words.js';
import { claimDue, deleteSubscription } from '../db/push.js';
import { bus } from '../events.js';
import { pushKeys } from './keys.js';

// Sends "WICKET!" to the phones that asked for it, also when the app is closed.
// The demo match never stops, so each fan gets at most one alert per pushGapMs, and
// alerts end by themselves after pushHours.
// It listens like the commentary does: a slow push service can't hold up a ball.

const AT_ONCE = 50; // messages on their way at the same time

export function startWicketAlerts({ send = sendNotification } = {}) {
  async function onBall(ball) {
    if (!ball.wicket) return;
    try {
      const fans = await claimDue(ball.matchId, config.pushGapMs);
      if (fans.length === 0) return;
      const { publicKey, privateKey } = await pushKeys();
      const text = JSON.stringify(wicketMessage(ball));
      const options = {
        vapidDetails: { subject: config.publicUrl, publicKey, privateKey },
        TTL: 60, // a minute late is no news any more
        urgency: 'high',
        timeout: 10_000,
      };
      for (let i = 0; i < fans.length; i += AT_ONCE) {
        await Promise.all(fans.slice(i, i + AT_ONCE).map((fan) => sendTo(fan, text, options)));
      }
    } catch (err) {
      console.error('Wicket alerts failed:', err.message);
    }
  }

  async function sendTo({ endpoint, p256dh, auth }, text, options) {
    try {
      await send({ endpoint, keys: { p256dh, auth } }, text, options);
    } catch (err) {
      // 404 or 410: the fan turned alerts off in the browser, or removed the app.
      if (err.statusCode === 404 || err.statusCode === 410) await deleteSubscription(endpoint);
      else console.error('Wicket alert not sent:', err.statusCode ?? err.message);
    }
  }

  bus.on('ball', onBall);
  return () => bus.off('ball', onBall);
}

export function wicketMessage(ball) {
  const chase = ball.score.target === null ? null : chaseText(ball, config.oversPerInnings);
  return {
    title: `WICKET! ${ball.dismissed}, ${ball.wicket}`,
    body: [
      `${teamName(ball.battingTeam)} ${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs} overs.`,
      `Bowler: ${ball.bowler}.`,
      chase && `${chase}.`,
    ].filter(Boolean).join(' '),
  };
}

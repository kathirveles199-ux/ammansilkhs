import { deleteStreamVideo } from './cloudflare.js';

export async function runCleanup({ pool, cfg, now = new Date(), log = () => {} }) {
  if (!cfg.appExpiresAt) {
    log('APP_EXPIRES_AT is not configured; automatic deletion is disabled.');
    return { deleted: false, reason: 'expiryNotConfigured' };
  }
  const deleteAfter = new Date(cfg.appExpiresAt.getTime() + cfg.cleanupGraceDays * 86400_000);
  if (now < deleteAfter) {
    return { deleted: false, deleteAfter: deleteAfter.toISOString() };
  }

  const { rows: videos } = await pool.query('select cloudflare_uid from vp_videos');
  const failures = [];
  for (const video of videos) {
    try {
      await deleteStreamVideo(cfg, video.cloudflare_uid);
    } catch (error) {
      failures.push({ uid: video.cloudflare_uid, message: error.message });
    }
  }
  if (failures.length) {
    log('Cleanup was not completed because one or more Stream videos could not be deleted.');
    return { deleted: false, failures };
  }

  await pool.query('truncate table vp_sessions, vp_watch_intervals, vp_play_events, vp_play_sessions, vp_video_access, vp_videos, vp_users restart identity cascade');
  log('Temporary portal data and Cloudflare Stream videos have been deleted.');
  return { deleted: true, videosDeleted: videos.length };
}

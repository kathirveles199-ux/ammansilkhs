import crypto from 'node:crypto';
import fs from 'node:fs';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { hashPassword, verifyPassword, makeSessionToken, hashSessionToken } from './auth.js';
import { transaction } from './db.js';
import { mergeIntervals, watchedRangeFromEvent } from './tracking.js';
import { createDirectUpload, makeVideoPrivate, getVideo, createPlaybackToken, deleteStreamVideo, playerUrl } from './cloudflare.js';

const COOKIE = 'vp_session';
const loginFailures = new Map();
const EVENT_TYPES = ['play', 'pause', 'heartbeat', 'seeking', 'seeked', 'ended', 'visibility_hidden'];

function csvCell(value) {
  const text = String(value ?? '');
  return '"' + text.replaceAll('"', '""') + '"';
}

export async function buildApp({ pool, cfg, clock = () => new Date(), logger = false }) {
  const app = Fastify({ logger, bodyLimit: 256 * 1024 });
  await app.register(cookie);

  app.decorateRequest('user', null);
  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    reply.header('Content-Security-Policy', [
      "default-src 'self'",
      "script-src 'self' https://embed.cloudflarestream.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https://customer-*.cloudflarestream.com",
      "frame-src https://customer-*.cloudflarestream.com",
      "connect-src 'self' https://api.cloudflare.com https://upload.videodelivery.net",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '));
    if (req.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
    return payload;
  });

  app.addHook('preHandler', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return;
    const origin = req.headers.origin;
    if (origin && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && origin !== cfg.appOrigin) {
      return reply.code(403).send({ code: 'badOrigin', message: 'This request origin is not allowed.' });
    }
    const token = req.cookies?.[COOKIE];
    if (!token) return;
    const { rows } = await pool.query(
      `select u.id, u.name, u.email, u.role, u.active
       from vp_sessions s join vp_users u on u.id = s.user_id
       where s.token_hash = $1 and s.expires_at > now() and u.active = true`,
      [hashSessionToken(token)],
    );
    req.user = rows[0] ?? null;
  });

  const sendError = (reply, status, code, message) => reply.code(status).send({ code, message });
  const needAuth = async (req, reply) => {
    if (!req.user) return sendError(reply, 401, 'signedOut', 'Please sign in to continue.');
    if (req.user.role === 'viewer' && cfg.appExpiresAt && clock() >= cfg.appExpiresAt) {
      return sendError(reply, 410, 'portalExpired', 'This private viewing period has ended.');
    }
  };
  const adminOnly = async (req, reply) => {
    await needAuth(req, reply);
    if (reply.sent) return;
    if (req.user.role !== 'admin') return sendError(reply, 403, 'noAccess', 'Administrator access is required.');
  };
  const adminBeforeExpiry = async (req, reply) => {
    await adminOnly(req, reply);
    if (reply.sent) return;
    if (cfg.appExpiresAt && clock() >= cfg.appExpiresAt && !['GET', 'HEAD'].includes(req.method)) {
      return sendError(reply, 410, 'portalExpired', 'The portal has expired; only report export remains available.');
    }
  };

  const setSessionCookie = (reply, token) => reply.setCookie(COOKIE, token, {
    httpOnly: true,
    secure: cfg.secureCookies,
    sameSite: 'strict',
    path: '/',
    maxAge: cfg.sessionHours * 3600,
  });

  app.get('/api/health', async () => ({
    ok: true,
    expiresAt: cfg.appExpiresAt?.toISOString() ?? null,
    expired: Boolean(cfg.appExpiresAt && clock() >= cfg.appExpiresAt),
  }));

  app.post('/api/auth/login', {
    schema: { body: {
      type: 'object', additionalProperties: false, required: ['email', 'password'],
      properties: { email: { type: 'string', minLength: 3, maxLength: 254 }, password: { type: 'string', minLength: 1, maxLength: 200 } },
    } },
  }, async (req, reply) => {
    const email = req.body.email.trim().toLowerCase();
    const nowMs = clock().getTime();
    const attemptKey = req.ip + ':' + email;
    const previousAttempt = loginFailures.get(attemptKey);
    if (previousAttempt?.blockedUntil && previousAttempt.blockedUntil > nowMs) {
      return sendError(reply, 429, 'loginThrottled', 'Too many unsuccessful attempts. Please try again in 15 minutes.');
    }
    const { rows: [user] } = await pool.query('select * from vp_users where lower(email) = $1 and active = true', [email]);
    if (!user || !(await verifyPassword(req.body.password, user.password_hash))) {
      const withinWindow = previousAttempt && nowMs - previousAttempt.firstAttempt < 15 * 60 * 1000;
      const count = withinWindow ? previousAttempt.count + 1 : 1;
      loginFailures.set(attemptKey, {
        firstAttempt: withinWindow ? previousAttempt.firstAttempt : nowMs,
        count,
        blockedUntil: count >= 8 ? nowMs + 15 * 60 * 1000 : null,
      });
      return sendError(reply, 401, 'invalidLogin', 'Email or password is incorrect.');
    }
    loginFailures.delete(attemptKey);
    if (user.role === 'viewer' && cfg.appExpiresAt && clock() >= cfg.appExpiresAt) {
      return sendError(reply, 410, 'portalExpired', 'This private viewing period has ended.');
    }
    const token = makeSessionToken();
    await pool.query(
      'insert into vp_sessions(token_hash, user_id, expires_at) values($1,$2,$3)',
      [hashSessionToken(token), user.id, new Date(clock().getTime() + cfg.sessionHours * 3600_000)],
    );
    setSessionCookie(reply, token);
    return { user: { id: user.id, name: user.name, email: user.email, role: user.role } };
  });

  app.get('/api/session', { preHandler: needAuth }, async (req) => ({
    user: { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role },
    expiresAt: cfg.appExpiresAt?.toISOString() ?? null,
  }));

  app.post('/api/auth/logout', { preHandler: needAuth }, async (req, reply) => {
    const token = req.cookies?.[COOKIE];
    if (token) await pool.query('delete from vp_sessions where token_hash = $1', [hashSessionToken(token)]);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/admin/overview', { preHandler: adminOnly }, async () => {
    const [viewers, videos, watches] = await Promise.all([
      pool.query("select count(*)::int as count from vp_users where role = 'viewer' and active = true"),
      pool.query("select count(*)::int as count, count(*) filter (where status = 'ready')::int as ready from vp_videos"),
      pool.query('select coalesce(sum(end_second - start_second), 0)::bigint as seconds from vp_watch_intervals'),
    ]);
    return {
      viewers: viewers.rows[0].count,
      videos: videos.rows[0].count,
      readyVideos: videos.rows[0].ready,
      trackedWatchSeconds: Number(watches.rows[0].seconds),
      expiresAt: cfg.appExpiresAt?.toISOString() ?? null,
    };
  });

  app.get('/api/admin/viewers', { preHandler: adminOnly }, async () => {
    const { rows } = await pool.query(
      `select u.id, u.name, u.email, u.active, u.created_at,
       (select count(*)::int from vp_video_access a where a.user_id = u.id) as assigned_videos,
       (select count(*)::int from vp_play_sessions p where p.user_id = u.id) as sessions
       from vp_users u where u.role = 'viewer' order by u.created_at`,
    );
    return { viewers: rows };
  });

  app.post('/api/admin/viewers', {
    preHandler: adminBeforeExpiry,
    schema: { body: {
      type: 'object', additionalProperties: false, required: ['name', 'email', 'password'],
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 100 },
        email: { type: 'string', minLength: 3, maxLength: 254 },
        password: { type: 'string', minLength: 10, maxLength: 100 },
      },
    } },
  }, async (req, reply) => {
    const email = req.body.email.trim().toLowerCase();
    const { rows: [count] } = await pool.query("select count(*)::int as count from vp_users where role = 'viewer'");
    if (count.count >= 3) return sendError(reply, 409, 'viewerLimit', 'This portal is limited to three viewer accounts.');
    try {
      const passwordHash = await hashPassword(req.body.password);
      const { rows: [viewer] } = await pool.query(
        "insert into vp_users(name,email,password_hash,role) values($1,$2,$3,'viewer') returning id,name,email,active,created_at",
        [req.body.name.trim(), email, passwordHash],
      );
      return reply.code(201).send({ viewer });
    } catch (error) {
      if (error.code === '23505') return sendError(reply, 409, 'emailExists', 'An account already exists with this email.');
      throw error;
    }
  });

  app.patch('/api/admin/viewers/:id', {
    preHandler: adminBeforeExpiry,
    schema: { body: { type: 'object', additionalProperties: false, required: ['active'], properties: { active: { type: 'boolean' } } } },
  }, async (req, reply) => {
    if (req.body.active) {
      const { rows: [count] } = await pool.query(
        "select count(*)::int as count from vp_users where role='viewer' and active=true and id <> $1",
        [req.params.id],
      );
      if (count.count >= 3) return sendError(reply, 409, 'viewerLimit', 'Only three viewers can be active at once.');
    }
    const { rows: [viewer] } = await pool.query(
      "update vp_users set active = $1 where id = $2 and role = 'viewer' returning id,name,email,active",
      [req.body.active, req.params.id],
    );
    if (!viewer) return sendError(reply, 404, 'notFound', 'Viewer account was not found.');
    if (!req.body.active) await pool.query('delete from vp_sessions where user_id = $1', [viewer.id]);
    return { viewer };
  });

  async function refreshVideoStatus(video) {
    if (!['processing', 'uploading'].includes(video.status)) return video;
    try {
      const remote = await getVideo(cfg, video.cloudflare_uid);
      const status = remote.readyToStream ? 'ready' : (remote.status?.state === 'error' ? 'error' : 'processing');
      const duration = Math.round(Number(remote.duration) || 0);
      if (status !== video.status || duration !== video.duration_seconds) {
        const { rows: [updated] } = await pool.query(
          'update vp_videos set status=$1,duration_seconds=$2,updated_at=now() where id=$3 returning *',
          [status, duration, video.id],
        );
        return updated;
      }
    } catch (error) {
      reqSafeLog(app, error, 'Unable to refresh Cloudflare video status');
    }
    return video;
  }

  app.get('/api/admin/videos', { preHandler: adminOnly }, async () => {
    const { rows } = await pool.query('select * from vp_videos order by created_at desc');
    const refreshed = await Promise.all(rows.map(refreshVideoStatus));
    const access = await pool.query('select video_id,user_id from vp_video_access');
    const byVideo = new Map();
    for (const row of access.rows) {
      if (!byVideo.has(row.video_id)) byVideo.set(row.video_id, []);
      byVideo.get(row.video_id).push(row.user_id);
    }
    return { videos: refreshed.map((video) => ({ ...video, viewerIds: byVideo.get(video.id) ?? [] })) };
  });

  app.post('/api/admin/videos/upload', {
    preHandler: adminBeforeExpiry,
    schema: { body: {
      type: 'object', additionalProperties: false, required: ['title'],
      properties: { title: { type: 'string', minLength: 1, maxLength: 160 }, description: { type: 'string', maxLength: 1000 } },
    } },
  }, async (req, reply) => {
    const upload = await createDirectUpload(cfg, req.body.title);
    const { rows: [video] } = await pool.query(
      "insert into vp_videos(title,description,cloudflare_uid,status) values($1,$2,$3,'uploading') returning id,title,status,created_at",
      [req.body.title.trim(), req.body.description?.trim() ?? '', upload.uid],
    );
    return reply.code(201).send({ video, uploadUrl: upload.uploadURL, maxUploadBytes: cfg.maxUploadBytes });
  });

  app.post('/api/admin/videos/:id/complete', { preHandler: adminBeforeExpiry }, async (req, reply) => {
    const { rows: [video] } = await pool.query('select * from vp_videos where id=$1', [req.params.id]);
    if (!video) return sendError(reply, 404, 'notFound', 'Video was not found.');
    await makeVideoPrivate(cfg, video.cloudflare_uid);
    await pool.query("update vp_videos set status='processing',uploaded_at=coalesce(uploaded_at,now()),updated_at=now() where id=$1", [video.id]);
    return { ok: true, status: 'processing' };
  });

  app.put('/api/admin/videos/:id/access', {
    preHandler: adminBeforeExpiry,
    schema: { body: { type: 'object', additionalProperties: false, required: ['userIds'], properties: { userIds: { type: 'array', maxItems: 3, uniqueItems: true, items: { type: 'string', format: 'uuid' } } } } },
  }, async (req, reply) => {
    const { rows: [video] } = await pool.query('select id from vp_videos where id=$1', [req.params.id]);
    if (!video) return sendError(reply, 404, 'notFound', 'Video was not found.');
    const { rows: viewers } = await pool.query(
      "select id from vp_users where role='viewer' and active=true and id = any($1::uuid[])", [req.body.userIds],
    );
    if (viewers.length !== req.body.userIds.length) return sendError(reply, 400, 'invalidViewer', 'One or more selected viewers are unavailable.');
    await transaction(pool, async (db) => {
      await db.query('delete from vp_video_access where video_id=$1', [video.id]);
      for (const viewer of viewers) await db.query('insert into vp_video_access(user_id,video_id) values($1,$2)', [viewer.id, video.id]);
    });
    return { ok: true, userIds: viewers.map((viewer) => viewer.id) };
  });

  app.delete('/api/admin/videos/:id', { preHandler: adminBeforeExpiry }, async (req, reply) => {
    const { rows: [video] } = await pool.query('select * from vp_videos where id=$1', [req.params.id]);
    if (!video) return sendError(reply, 404, 'notFound', 'Video was not found.');
    await deleteStreamVideo(cfg, video.cloudflare_uid);
    await pool.query('delete from vp_videos where id=$1', [video.id]);
    return { ok: true };
  });

  app.get('/api/videos', { preHandler: needAuth }, async (req) => {
    const { rows } = await pool.query(
      `select v.id,v.title,v.description,v.duration_seconds,v.status,v.created_at,
       (select max(e.position_seconds) from vp_play_events e where e.video_id=v.id and e.user_id=$1) as last_position,
       (select max(e.created_at) from vp_play_events e where e.video_id=v.id and e.user_id=$1) as last_viewed
       from vp_video_access a join vp_videos v on v.id=a.video_id
       where a.user_id=$1 and v.status='ready' order by v.created_at desc`,
      [req.user.id],
    );
    const { rows: intervals } = await pool.query(
      'select video_id,start_second,end_second from vp_watch_intervals where user_id=$1',
      [req.user.id],
    );
    const byVideo = new Map();
    for (const interval of intervals) {
      if (!byVideo.has(interval.video_id)) byVideo.set(interval.video_id, []);
      byVideo.get(interval.video_id).push(interval);
    }
    return {
      videos: rows.map((video) => {
        const merged = mergeIntervals(byVideo.get(video.id) ?? []);
        const uniqueWatchedSeconds = merged.reduce((sum, [start, end]) => sum + end - start, 0);
        return { ...video, uniqueWatchedSeconds };
      }),
    };
  });

  app.post('/api/videos/:id/play', { preHandler: needAuth }, async (req, reply) => {
    const { rows: [video] } = await pool.query(
      `select v.* from vp_videos v join vp_video_access a on a.video_id=v.id
       where v.id=$1 and a.user_id=$2 and v.status='ready'`,
      [req.params.id, req.user.id],
    );
    if (!video) return sendError(reply, 404, 'notAvailable', 'This video is not assigned to your account or is not ready.');
    const token = await createPlaybackToken(cfg, video.cloudflare_uid, clock());
    const sessionId = crypto.randomUUID();
    await pool.query('insert into vp_play_sessions(id,user_id,video_id) values($1,$2,$3)', [sessionId, req.user.id, video.id]);
    const { rows: [progress] } = await pool.query(
      'select position_seconds from vp_play_events where user_id=$1 and video_id=$2 order by created_at desc limit 1',
      [req.user.id, video.id],
    );
    return {
      sessionId,
      playerUrl: playerUrl(cfg, token),
      resumeSeconds: Math.max(0, Math.min(Number(progress?.position_seconds) || 0, video.duration_seconds || 0)),
      video: { id: video.id, title: video.title, durationSeconds: video.duration_seconds },
    };
  });

  app.post('/api/playback/:sessionId/events', {
    preHandler: needAuth,
    schema: { body: {
      type: 'object', additionalProperties: false, required: ['eventType', 'positionSeconds', 'durationSeconds', 'playbackRate', 'isPlaying'],
      properties: {
        eventType: { type: 'string', enum: EVENT_TYPES },
        positionSeconds: { type: 'number', minimum: 0 },
        durationSeconds: { type: 'number', minimum: 0 },
        playbackRate: { type: 'number', minimum: 0.25, maximum: 4 },
        isPlaying: { type: 'boolean' },
      },
    } },
  }, async (req, reply) => {
    const body = req.body;
    const now = clock();
    const saved = await transaction(pool, async (db) => {
      const { rows: [session] } = await db.query(
        'select p.*, v.duration_seconds as video_duration from vp_play_sessions p join vp_videos v on v.id=p.video_id where p.id=$1 and p.user_id=$2 for update of p',
        [req.params.sessionId, req.user.id],
      );
      if (!session) return false;
      const duration = Math.max(0, Number(session.video_duration) || Number(body.durationSeconds) || 0);
      const position = Math.max(0, Math.min(Number(body.positionSeconds), duration || Number.MAX_SAFE_INTEGER));
      const rate = Math.max(0.25, Math.min(4, Number(body.playbackRate) || 1));

      const watchedRange = watchedRangeFromEvent({
        wasPlaying: session.was_playing,
        isSeeking: session.is_seeking,
        eventType: body.eventType,
        lastSeenAt: session.last_seen_at,
        lastPosition: session.last_position,
        lastRate: session.last_rate,
        position,
        duration,
        now,
      });
      if (watchedRange) await db.query(
        'insert into vp_watch_intervals(session_id,user_id,video_id,start_second,end_second) values($1,$2,$3,$4,$5)',
        [session.id, req.user.id, session.video_id, watchedRange.start, watchedRange.end],
      );

      await db.query(
        `insert into vp_play_events(session_id,user_id,video_id,event_type,position_seconds,duration_seconds,playback_rate)
         values($1,$2,$3,$4,$5,$6,$7)`,
        [session.id, req.user.id, session.video_id, body.eventType, position, duration, rate],
      );

      let wasPlaying = Boolean(body.isPlaying);
      if (body.eventType === 'play') wasPlaying = true;
      if (['pause', 'ended', 'visibility_hidden'].includes(body.eventType)) wasPlaying = false;
      let seeking = Boolean(session.is_seeking);
      if (body.eventType === 'seeking') seeking = true;
      if (body.eventType === 'seeked') seeking = false;
      const resetPosition = ['seeked', 'seeking'].includes(body.eventType);
      await db.query(
        `update vp_play_sessions set last_position=$1,last_seen_at=$2,was_playing=$3,is_seeking=$4,last_rate=$5,
         ended_at=case when $6 then $2 else ended_at end where id=$7`,
        [position, now, wasPlaying, seeking, rate, body.eventType === 'ended', session.id],
      );
      if (resetPosition && body.eventType === 'seeked') {
        await db.query('update vp_play_sessions set last_seen_at=$1 where id=$2', [now, session.id]);
      }
      return true;
    });
    if (!saved) return sendError(reply, 404, 'sessionNotFound', 'Playback session is no longer active.');
    return { ok: true };
  });

  async function reportRows() {
    const [assignments, intervals, sessions, activity] = await Promise.all([
      pool.query(
        `select u.id as viewer_id,u.name as viewer_name,u.email,v.id as video_id,v.title,v.duration_seconds
         from vp_video_access a join vp_users u on u.id=a.user_id join vp_videos v on v.id=a.video_id
         where u.role='viewer' order by u.name,v.title`,
      ),
      pool.query('select user_id,video_id,start_second,end_second from vp_watch_intervals order by start_second'),
      pool.query('select user_id,video_id,count(*)::int as session_count from vp_play_sessions group by user_id,video_id'),
      pool.query('select user_id,video_id,max(created_at) as last_viewed from vp_play_events group by user_id,video_id'),
    ]);
    const key = (userId, videoId) => userId + ':' + videoId;
    const intervalMap = new Map();
    for (const row of intervals.rows) {
      const k = key(row.user_id, row.video_id);
      if (!intervalMap.has(k)) intervalMap.set(k, []);
      intervalMap.get(k).push(row);
    }
    const sessionsMap = new Map(sessions.rows.map((row) => [key(row.user_id, row.video_id), row.session_count]));
    const activityMap = new Map(activity.rows.map((row) => [key(row.user_id, row.video_id), row.last_viewed]));
    return assignments.rows.map((row) => {
      const k = key(row.viewer_id, row.video_id);
      const raw = intervalMap.get(k) ?? [];
      const merged = mergeIntervals(raw);
      const uniqueSeconds = merged.reduce((sum, [start, end]) => sum + (end - start), 0);
      const totalSeconds = raw.reduce((sum, item) => sum + (Number(item.end_second) - Number(item.start_second)), 0);
      const duration = Number(row.duration_seconds) || 0;
      return {
        viewerId: row.viewer_id, viewer: row.viewer_name, email: row.email,
        videoId: row.video_id, video: row.title, durationSeconds: duration,
        uniqueWatchedSeconds: uniqueSeconds,
        totalWatchedSeconds: totalSeconds,
        completionPercent: duration ? Math.min(100, Math.round(uniqueSeconds / duration * 100)) : 0,
        sessionCount: sessionsMap.get(k) ?? 0,
        lastViewed: activityMap.get(k) ?? null,
        segments: merged.map(([start, end]) => ({ start, end })),
      };
    });
  }

  app.get('/api/admin/reports', { preHandler: adminOnly }, async () => ({ reports: await reportRows() }));

  app.get('/api/admin/reports.csv', { preHandler: adminOnly }, async (req, reply) => {
    const rows = await reportRows();
    const header = ['Viewer', 'Email', 'Video', 'Duration (seconds)', 'Unique watched (seconds)', 'Total tracked (seconds)', 'Completion (%)', 'Sessions', 'Last viewed'];
    const lines = [header.map(csvCell).join(',')];
    for (const row of rows) lines.push([
      row.viewer, row.email, row.video, row.durationSeconds, row.uniqueWatchedSeconds,
      row.totalWatchedSeconds, row.completionPercent, row.sessionCount, row.lastViewed ?? '',
    ].map(csvCell).join(','));
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', 'attachment; filename="private-video-viewing-report.csv"');
    return lines.join('\r\n');
  });

  app.setErrorHandler((error, req, reply) => {
    if (error.validation) return sendError(reply, 400, 'badRequest', 'The submitted information is invalid.');
    req.log.error(error);
    return sendError(reply, 500, 'serverError', 'The request could not be completed.');
  });

  if (fs.existsSync(cfg.appDir)) await app.register(fastifyStatic, { root: cfg.appDir, prefix: '/' });

  return app;
}

function reqSafeLog(app, error, message) {
  app.log.warn({ err: error }, message);
}

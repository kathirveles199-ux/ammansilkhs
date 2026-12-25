import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

function loadStreamSdk() {
  if (window.Stream) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let script = document.querySelector('script[data-stream-player-sdk]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://embed.cloudflarestream.com/embed/sdk.latest.js';
      script.async = true;
      script.dataset.streamPlayerSdk = 'true';
      document.head.appendChild(script);
    }
    script.addEventListener('load', resolve, { once: true });
    script.addEventListener('error', () => reject(new Error('The video player could not be loaded.')), { once: true });
    if (window.Stream) resolve();
  });
}

export default function CloudflarePlayer({ playerUrl, sessionId, viewerName, viewerEmail, resumeSeconds = 0 }) {
  const iframeRef = useRef(null);
  const [playerError, setPlayerError] = useState('');

  useEffect(() => {
    let player;
    let heartbeat;
    let active = true;
    let isPlaying = false;
    const send = (eventType, playingOverride) => {
      if (!player || !active) return;
      const payload = {
        eventType,
        positionSeconds: Number(player.currentTime) || 0,
        durationSeconds: Number(player.duration) || 0,
        playbackRate: Number(player.playbackRate) || 1,
        isPlaying: typeof playingOverride === 'boolean' ? playingOverride : isPlaying,
      };
      api('/api/playback/' + sessionId + '/events', {
        method: 'POST',
        body: JSON.stringify(payload),
        keepalive: eventType === 'visibility_hidden',
      }).catch(() => {});
    };

    loadStreamSdk().then(() => {
      if (!active || !iframeRef.current) return;
      player = window.Stream(iframeRef.current);
      player.addEventListener('play', () => { isPlaying = true; send('play', true); });
      player.addEventListener('pause', () => { isPlaying = false; send('pause', false); });
      player.addEventListener('seeking', () => send('seeking', isPlaying));
      player.addEventListener('seeked', () => send('seeked', isPlaying));
      player.addEventListener('ended', () => { isPlaying = false; send('ended', false); });
      player.addEventListener('loadedmetadata', () => {
        if (resumeSeconds > 5 && resumeSeconds < Number(player.duration || 0) - 5) {
          player.currentTime = resumeSeconds;
        }
      });
      heartbeat = window.setInterval(() => send('heartbeat'), 10000);
    }).catch((error) => setPlayerError(error.message));

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') send('visibility_hidden', false);
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisibility);
      if (player && isPlaying) {
        const payload = {
          eventType: 'visibility_hidden',
          positionSeconds: Number(player.currentTime) || 0,
          durationSeconds: Number(player.duration) || 0,
          playbackRate: Number(player.playbackRate) || 1,
          isPlaying: false,
        };
        fetch('/api/playback/' + sessionId + '/events', {
          method: 'POST', credentials: 'same-origin', keepalive: true,
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        }).catch(() => {});
      }
    };
  }, [playerUrl, sessionId, resumeSeconds]);

  return (
    <div className="player-frame">
      <iframe
        ref={iframeRef}
        src={playerUrl}
        title="Private video player"
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;"
        allowFullScreen
      />
      <div className="viewer-watermark viewer-watermark-top">{viewerName} · PRIVATE</div>
      <div className="viewer-watermark viewer-watermark-bottom">{viewerEmail}</div>
      {playerError && <div className="player-error">{playerError}</div>}
    </div>
  );
}

// Joins the scene pictures into the two MP4 videos with ffmpeg (slow zoom + cross-fades, silent audio track).
// Usage: node render.mjs            (both)   |   node render.mjs ad   |   node render.mjs guide
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ad, guide, GUIDE_SECS } from './scenes.mjs';

const HERE = import.meta.dirname;
const FPS = 30, FADE = 0.5;
const jobs = { ad: [ad, 'DineSync-Ad.mp4', 3.4], guide: [guide, 'DineSync-Setup-Guide.mp4', GUIDE_SECS] };

for (const kind of process.argv[2] ? [process.argv[2]] : Object.keys(jobs)) {
  const [scenes, file, fallback] = jobs[kind];
  const secs = scenes.map(s => s.secs || fallback);
  const args = ['-y', '-loglevel', 'error', '-stats'];
  scenes.forEach((_, i) => args.push('-i', path.join(HERE, 'frames', `${kind}-${String(i + 1).padStart(2, '0')}.png`)));
  const parts = [];
  scenes.forEach((_, i) => {
    const n = Math.round(secs[i] * FPS);
    // Alternate a gentle push-in and pull-back so consecutive scenes do not feel identical.
    const zoom = i % 2 === 0 ? `1+0.035*on/${n}` : `1.035-0.035*on/${n}`;
    parts.push(`[${i}:v]scale=1620:2880,zoompan=z='${zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${n}:s=1080x1920:fps=${FPS},format=yuv420p,setsar=1[v${i}]`);
  });
  let last = 'v0', elapsed = secs[0];
  for (let i = 1; i < scenes.length; i++) {
    const out = i === scenes.length - 1 ? 'vout' : `x${i}`;
    parts.push(`[${last}][v${i}]xfade=transition=fade:duration=${FADE}:offset=${(elapsed - FADE).toFixed(3)}[${out}]`);
    elapsed += secs[i] - FADE; last = out;
  }
  args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
  args.push('-filter_complex', parts.join(';'), '-map', '[vout]', '-map', `${scenes.length}:a`, '-t', elapsed.toFixed(3),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', path.resolve(HERE, '..', file));
  console.log(`rendering ${file}: ${scenes.length} scenes, ${elapsed.toFixed(1)} s`);
  const run = spawnSync('ffmpeg', args, { stdio: 'inherit' });
  if (run.status !== 0) process.exit(run.status || 1);
}

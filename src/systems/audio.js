// Музыка и звуки. Музыка плавно перетекает между темами (лес <-> бой и т.д.).
// M — выключить/включить звук; громкость музыки и звуков — в меню паузы (Esc). Настройки хранятся в localStorage.
const MUSIC_VOL = 0.45;
const SFX_VOL = 0.7;
const MUTE_KEY = 'gnomski-dom-mute';
const VOL_KEY = 'gnomski-dom-volume';

export const MUSIC = ['m_title', 'm_forest', 'm_battle', 'm_campfire', 'm_bottles', 'm_city', 'm_bazaar', 'm_fortress', 'm_boss', 'm_cellar', 'm_snow', 'm_source', 'm_dawn', 'm_joy', 'm_house'];
export const SFX = ['s_swing', 's_swing_heavy', 's_hit', 's_metal', 's_step', 's_dodge', 's_glass', 's_splash',
  's_levelup', 's_growl', 's_yelp', 's_groan', 's_hurt', 's_death', 's_click', 's_rage', 's_fire', 's_heal', 's_throw', 's_crowd', 's_door', 's_hit_heavy', 's_gore',
  's_snow_step', 's_snow_crack', 's_snow_fall', 's_wind', 's_sweep', 's_splat', 's_barrel', 's_avalanche', 's_wind_gust', 's_chop', 's_timber', 's_fart', 's_plop', 's_pickup', 's_trip', 's_sizzle', 's_laugh', 's_alarm'];

export function preloadAudio(scene) {
  [...MUSIC, ...SFX].forEach((k) => scene.load.audio(k, `assets/audio/${k}.mp3`));
}

class AudioManager {
  constructor(game) {
    this.game = game;
    this.current = null;
    this.currentKey = null;
    try { this.muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { this.muted = false; }
    game.sound.mute = this.muted;
    // громкость 0..1; в localStorage может лежать что угодно — проверяем
    this.vol = { music: 1, sfx: 1 };
    try {
      const v = JSON.parse(localStorage.getItem(VOL_KEY));
      for (const k of ['music', 'sfx']) if (Number.isFinite(v?.[k])) this.vol[k] = Math.min(1, Math.max(0, v[k]));
    } catch { /* останется полная */ }
  }

  setVolume(kind, v) {
    this.vol[kind] = Math.min(1, Math.max(0, Math.round(v * 10) / 10));
    try { localStorage.setItem(VOL_KEY, JSON.stringify(this.vol)); } catch { /* ничего */ }
    if (kind === 'music' && this.current) { this.current.fadeId = null; this.current.setVolume(MUSIC_VOL * this.vol.music); }
  }

  // Плавно изменить громкость. Считаем по реальному времени, а не твином сцены:
  // сцена может встать на паузу или закрыться посреди перехода.
  fadeTo(_scene, snd, to, ms, done) {
    const from = snd.volume, t0 = performance.now();
    const id = snd.fadeId = {};   // новый переход или ручная громкость отменяют старый
    const step = () => {
      if (!snd.manager || snd.pendingRemove || snd.fadeId !== id) return;
      const k = Math.min(1, (performance.now() - t0) / ms);
      snd.setVolume(from + (to - from) * k);
      if (k < 1) requestAnimationFrame(step); else done?.();
    };
    requestAnimationFrame(step);
  }

  // Переключить музыку с плавным переходом
  music(key, scene, fade = 1200) {
    if (this.currentKey === key) return;
    const old = this.current;
    if (old) this.fadeTo(scene, old, 0, fade, () => { if (old.manager) { old.stop(); old.destroy(); } });
    this.currentKey = key;
    if (!key) { this.current = null; return; }
    const m = this.game.sound.add(key, { loop: true, volume: 0 });
    m.play();
    this.fadeTo(scene, m, MUSIC_VOL * this.vol.music, fade);
    this.current = m;
  }

  sfx(key, opts = {}) {
    if (!this.game.cache.audio.exists(key)) return;
    this.game.sound.play(key, {
      volume: (opts.volume ?? 1) * SFX_VOL * this.vol.sfx,
      rate: opts.rate ?? 1 + (Math.random() - 0.5) * (opts.vary ?? 0.1), // разброс высоты — звук не надоедает
      detune: 0,
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    this.game.sound.mute = this.muted;
    try { localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0'); } catch { /* ничего */ }
    return this.muted;
  }
}

export function audio(game) {
  if (!game.audioMgr) game.audioMgr = new AudioManager(game);
  return game.audioMgr;
}

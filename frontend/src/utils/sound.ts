let audioCtx: AudioContext | null = null;

export function isSoundEnabled(): boolean {
  return localStorage.getItem('aabit_sound_on') !== 'false';
}

export function setSoundEnabled(enabled: boolean): void {
  localStorage.setItem('aabit_sound_on', String(enabled));
}

export function clickDetent(pitch = 920): void {
  if (!isSoundEnabled()) return;
  try {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioCtx) audioCtx = new AudioCtor();
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.016);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.02);
  } catch {
    // Ignore audio context errors when autoplay is blocked
  }
}

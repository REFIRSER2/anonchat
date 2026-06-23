/**
 * Voice channel sound effects using Web Audio API oscillator tones.
 * No external audio files required - generates short tonal sounds.
 */

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext {
  if (!audioCtx) {
    audioCtx = new AudioContext();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** Play a sequence of short tones */
function playTones(
  frequencies: number[],
  durations: number[],
  volume = 0.15,
  type: OscillatorType = 'sine',
) {
  try {
    const ctx = getCtx();
    let offset = ctx.currentTime;

    for (let i = 0; i < frequencies.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.value = frequencies[i];

      gain.gain.setValueAtTime(volume, offset);
      // Quick fade out to avoid clicks
      gain.gain.exponentialRampToValueAtTime(0.001, offset + durations[i]);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(offset);
      osc.stop(offset + durations[i]);
      offset += durations[i];
    }
  } catch {
    // AudioContext not available
  }
}

/** Ascending two-tone chime - user joined voice channel */
export function playJoinSound() {
  playTones([523.25, 659.25], [0.08, 0.12], 0.12, 'sine');
}

/** Descending two-tone chime - user left voice channel */
export function playLeaveSound() {
  playTones([659.25, 440.0], [0.08, 0.12], 0.12, 'sine');
}

/** Short click - mute toggled */
export function playMuteSound() {
  playTones([440], [0.04], 0.08, 'square');
}

/** Short higher click - unmute toggled */
export function playUnmuteSound() {
  playTones([587.33], [0.04], 0.08, 'square');
}

/** Low tone - deafen on */
export function playDeafenSound() {
  playTones([329.63, 261.63], [0.06, 0.08], 0.1, 'sine');
}

/** Rising tone - deafen off */
export function playUndeafenSound() {
  playTones([261.63, 329.63], [0.06, 0.08], 0.1, 'sine');
}

/** Short notification blip - disconnect */
export function playDisconnectSound() {
  playTones([523.25, 392.0, 329.63], [0.06, 0.06, 0.1], 0.1, 'sine');
}

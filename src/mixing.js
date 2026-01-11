import { applySlowFilterSweep } from './effects.js';

const SAMPLE_RATE = 44100;

/**
 * Apply reverb effect (simplified implementation)
 */
function applyReverb(audioBuffer, roomSize, damping, wetLevel) {
  const result = new Float32Array(audioBuffer.length);
  const delaySamples = Math.floor(roomSize * SAMPLE_RATE * 0.1); // 100ms base delay
  const delayLine = new Float32Array(delaySamples);
  let delayIndex = 0;

  for (let i = 0; i < audioBuffer.length; i++) {
    const input = audioBuffer[i];
    const delayed = delayLine[delayIndex];
    
    // Simple reverb: feedback with damping
    const reverb = delayed * damping;
    delayLine[delayIndex] = input + reverb;
    
    result[i] = input * (1 - wetLevel) + reverb * wetLevel;
    
    delayIndex = (delayIndex + 1) % delaySamples;
  }

  return result;
}

/**
 * Apply stereo width
 */
function applyStereoWidth(audioBuffer, width) {
  // Convert mono to stereo with width
  const left = new Float32Array(audioBuffer.length);
  const right = new Float32Array(audioBuffer.length);
  
  // Simple stereo widening: pan based on width
  const pan = (width - 0.5) * 2; // Convert 0-1 to -1 to 1
  
  for (let i = 0; i < audioBuffer.length; i++) {
    const sample = audioBuffer[i];
    left[i] = sample * (1 - pan * 0.5);
    right[i] = sample * (1 + pan * 0.5);
  }
  
  return { left, right };
}

/**
 * Mix all tracks and apply effects
 */
export function mixAudio(tracks, effects, mixingConfig, duration) {
  const DEBUG = process.env.DEBUG === '1' || process.env.DEBUG === 'true';
  const { master_volume, reverb, stereo_width } = mixingConfig;
  
  // Sum all tracks
  const totalSamples = Math.floor(duration * SAMPLE_RATE);
  let mixedBuffer = new Float32Array(totalSamples);
  
  if (DEBUG) console.log(`[DEBUG] [MIXING] Mixing ${tracks.length} tracks into ${totalSamples} samples`);
  
  // Mix tracks
  for (let t = 0; t < tracks.length; t++) {
    const trackBuffer = tracks[t];
    if (DEBUG) {
      let trackMax = 0;
      for (let i = 0; i < trackBuffer.length; i++) {
        const abs = Math.abs(trackBuffer[i]);
        if (abs > trackMax) trackMax = abs;
      }
      console.log(`[DEBUG] [MIXING] Track ${t} peak: ${trackMax.toFixed(4)}, length: ${trackBuffer.length}`);
    }
    
    for (let i = 0; i < Math.min(trackBuffer.length, mixedBuffer.length); i++) {
      mixedBuffer[i] += trackBuffer[i];
    }
  }
  
  if (DEBUG) {
    let mixedMax = 0;
    for (let i = 0; i < mixedBuffer.length; i++) {
      const abs = Math.abs(mixedBuffer[i]);
      if (abs > mixedMax) mixedMax = abs;
    }
    console.log(`[DEBUG] [MIXING] After track mixing peak: ${mixedMax.toFixed(4)}`);
  }
  
  // Apply noise effects
  for (const effect of effects) {
    if (effect.type === 'white_noise' || effect.type === 'pink_noise' || effect.type === 'brown_noise') {
      // Noise effects are already generated as buffers
      if (effect.buffer) {
        if (DEBUG) {
          let effectMax = 0;
          for (let i = 0; i < effect.buffer.length; i++) {
            const abs = Math.abs(effect.buffer[i]);
            if (abs > effectMax) effectMax = abs;
          }
          console.log(`[DEBUG] [MIXING] ${effect.type} peak: ${effectMax.toFixed(4)}, length: ${effect.buffer.length}`);
        }
        
        for (let i = 0; i < Math.min(effect.buffer.length, mixedBuffer.length); i++) {
          mixedBuffer[i] += effect.buffer[i];
        }
      }
    }
  }
  
  if (DEBUG) {
    let mixedMax = 0;
    for (let i = 0; i < mixedBuffer.length; i++) {
      const abs = Math.abs(mixedBuffer[i]);
      if (abs > mixedMax) mixedMax = abs;
    }
    console.log(`[DEBUG] [MIXING] After effects peak: ${mixedMax.toFixed(4)}`);
  }
  
  // Apply filter sweep effects
  for (const effect of effects) {
    if (effect.type === 'slow_filter_sweep' && effect.params.target === 'master') {
      // Skip if volume is 0 (effect disabled)
      if (effect.volume > 0) {
        if (DEBUG) console.log(`[DEBUG] [MIXING] Applying filter sweep with volume: ${effect.volume}`);
        const filtered = applySlowFilterSweep(mixedBuffer, effect, duration);
        // Mix filtered signal with original based on volume (wet/dry mix)
        for (let i = 0; i < mixedBuffer.length; i++) {
          mixedBuffer[i] = mixedBuffer[i] * (1 - effect.volume) + filtered[i] * effect.volume;
        }
      } else {
        if (DEBUG) console.log(`[DEBUG] [MIXING] Skipping filter sweep (volume: 0)`);
      }
    }
  }
  
  // Apply reverb
  if (reverb && reverb.enabled) {
    mixedBuffer = applyReverb(
      mixedBuffer,
      reverb.room_size || 0.5,
      reverb.damping || 0.5,
      reverb.wet_level || 0.3
    );
  }
  
  // Apply master volume
  if (DEBUG) console.log(`[DEBUG] [MIXING] Applying master volume: ${master_volume || 1.0}`);
  for (let i = 0; i < mixedBuffer.length; i++) {
    mixedBuffer[i] *= master_volume || 1.0;
  }
  
  // Normalize to prevent clipping
  let max = 0;
  for (let i = 0; i < mixedBuffer.length; i++) {
    max = Math.max(max, Math.abs(mixedBuffer[i]));
  }
  if (DEBUG) console.log(`[DEBUG] [MIXING] Peak before normalization: ${max.toFixed(4)}`);
  
  if (max > 0.95) {
    const scale = 0.95 / max;
    if (DEBUG) console.log(`[DEBUG] [MIXING] Normalizing with scale: ${scale.toFixed(4)}`);
    for (let i = 0; i < mixedBuffer.length; i++) {
      mixedBuffer[i] *= scale;
    }
  }
  
  if (DEBUG) {
    let finalMax = 0;
    for (let i = 0; i < mixedBuffer.length; i++) {
      const abs = Math.abs(mixedBuffer[i]);
      if (abs > finalMax) finalMax = abs;
    }
    console.log(`[DEBUG] [MIXING] Peak after master volume: ${finalMax.toFixed(4)}`);
  }
  
  // Apply stereo width
  if (DEBUG) console.log(`[DEBUG] [MIXING] Applying stereo width: ${stereo_width || 0.5}`);
  const stereo = applyStereoWidth(mixedBuffer, stereo_width || 0.5);
  
  if (DEBUG) {
    let maxL = 0, maxR = 0;
    for (let i = 0; i < stereo.left.length; i++) {
      const absL = Math.abs(stereo.left[i]);
      const absR = Math.abs(stereo.right[i]);
      if (absL > maxL) maxL = absL;
      if (absR > maxR) maxR = absR;
    }
    console.log(`[DEBUG] [MIXING] Final stereo peaks - L: ${maxL.toFixed(4)}, R: ${maxR.toFixed(4)}`);
  }
  
  return stereo;
}


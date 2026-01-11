import * as cache from './cache.js';
import { generateEnvelope as utilsGenerateEnvelope } from './utils.js';
import { 
  generateWaveform, 
  generateWhiteNoise, 
  generatePinkNoise, 
  generateBrownNoise,
  generateKick,
  generateSnare,
  generateHiHat
} from './shared/synth.js';

const SAMPLE_RATE = 44100;

/**
 * Generate or load cached oscillator audio
 */
export async function generateOscillatorAudio(waveform, frequency, duration, envelopeParams) {
  const cacheKey = cache.getOscillatorCacheKey(waveform, frequency, duration, envelopeParams);
  
  if (cache.cacheExists(cacheKey)) {
    const cachedData = cache.loadCache(cacheKey);
    return new Float32Array(cachedData.buffer);
  }

  // Use utils.js envelope generator because it matches legacy interface/cache key usage
  // The shared one is slightly different (Float32Array return vs array), but functionally similar.
  // We'll stick to utils one for now to avoid breaking changes, or update utils to use shared.
  const envelope = utilsGenerateEnvelope(
    envelopeParams.attack_seconds || 0,
    envelopeParams.decay_seconds || 0,
    envelopeParams.sustain_seconds || 0,
    envelopeParams.release_seconds || 0,
    duration,
    SAMPLE_RATE
  );

  const rawBuffer = generateWaveform(waveform, frequency, duration, SAMPLE_RATE);
  
  // Apply envelope
  const audioData = new Float32Array(rawBuffer.length);
  for (let i = 0; i < rawBuffer.length; i++) {
    audioData[i] = rawBuffer[i] * envelope[i];
  }
  
  // Cache the audio data as Float32Array
  cache.saveCache(cacheKey, audioData);
  
  return audioData;
}

/**
 * Generate or load cached noise audio
 */
export async function generateNoiseAudio(type, minFreq, maxFreq, duration, params = {}) {
  const cacheKey = cache.getNoiseCacheKey(type, minFreq, maxFreq, duration, params);
  
  if (cache.cacheExists(cacheKey)) {
    const cachedData = cache.loadCache(cacheKey);
    return new Float32Array(cachedData.buffer);
  }

  let audioData;
  if (type === 'white_noise') {
    audioData = generateWhiteNoise(duration, SAMPLE_RATE);
  } else if (type === 'pink_noise') {
    audioData = generatePinkNoise(duration, SAMPLE_RATE);
  } else if (type === 'brown_noise') {
    audioData = generateBrownNoise(duration, SAMPLE_RATE);
  } else {
    throw new Error(`Unknown noise type: ${type}`);
  }

  // Apply frequency filtering (Low/High/Band pass)
  // Shared synth generates full spectrum noise. Here we filter it.
  if (minFreq > 0 || maxFreq < 20000) {
    const samples = audioData.length;
    const filtered = new Float32Array(samples);
    const filterSize = Math.floor(SAMPLE_RATE / (Math.max(1, maxFreq - minFreq)));
    
    // Simple moving average filter as approximation (same as old code)
    for (let i = 0; i < samples; i++) {
      let sum = 0;
      let count = 0;
      for (let j = Math.max(0, i - filterSize); j <= Math.min(samples - 1, i + filterSize); j++) {
        sum += audioData[j];
        count++;
      }
      filtered[i] = sum / count;
    }
    audioData = filtered;
  }

  // Apply modulation if specified (Pink Noise specific in old code, now generic)
  if (params.modulation) {
    const { rate_hz, depth } = params.modulation;
    const modulationSamples = Math.floor(SAMPLE_RATE / rate_hz);
    for (let i = 0; i < audioData.length; i++) {
      const mod = 1 + depth * Math.sin(2 * Math.PI * i / modulationSamples);
      audioData[i] *= mod;
    }
  }

  // Apply fade in/out if specified
  if (params.fade_in_seconds) {
    const fadeSamples = Math.floor(params.fade_in_seconds * SAMPLE_RATE);
    for (let i = 0; i < Math.min(fadeSamples, audioData.length); i++) {
      audioData[i] *= i / fadeSamples;
    }
  }

  if (params.fade_out_seconds) {
    const fadeSamples = Math.floor(params.fade_out_seconds * SAMPLE_RATE);
    const startFade = Math.max(0, audioData.length - fadeSamples);
    for (let i = startFade; i < audioData.length; i++) {
      const fadePos = (i - startFade) / fadeSamples;
      audioData[i] *= (1 - fadePos);
    }
  }

  // Cache the audio data as Float32Array
  cache.saveCache(cacheKey, audioData);
  
  return audioData;
}

/**
 * Generate simple instrument sound (piano-like)
 */
export async function generateInstrumentAudio(instrument, frequency, duration, envelopeParams) {
  // Check if it's a drum instrument first
  if (['kick', 'snare', 'hihat'].includes(instrument.toLowerCase())) {
    return generateDrumAudio(instrument, duration, envelopeParams);
  }

  const cacheKey = cache.getInstrumentCacheKey(instrument, frequency, duration, envelopeParams);
  
  if (cache.cacheExists(cacheKey)) {
    const cachedData = cache.loadCache(cacheKey);
    return new Float32Array(cachedData.buffer);
  }

  // Simple piano-like sound: multiple harmonics with decay
  const samples = Math.floor(duration * SAMPLE_RATE);
  const buffer = new Float32Array(samples);
  const envelope = utilsGenerateEnvelope(
    envelopeParams.attack_seconds || 0,
    envelopeParams.decay_seconds || 0,
    envelopeParams.sustain_seconds || 0,
    envelopeParams.release_seconds || 0,
    duration,
    SAMPLE_RATE
  );

  // Generate harmonics for piano-like sound
  const harmonics = [1, 2, 3, 4, 5];
  const amplitudes = [1.0, 0.5, 0.25, 0.125, 0.0625];

  for (let i = 0; i < samples; i++) {
    let value = 0;
    const phase = (2 * Math.PI * frequency * i) / SAMPLE_RATE;
    
    for (let h = 0; h < harmonics.length; h++) {
      value += amplitudes[h] * Math.sin(phase * harmonics[h]);
    }
    
    buffer[i] = value * envelope[i] / harmonics.length;
  }

  // Cache the audio data as Float32Array
  cache.saveCache(cacheKey, buffer);
  
  return buffer;
}

/**
 * Generate Drum Audio
 */
export async function generateDrumAudio(type, duration, params = {}) {
  // Drums don't depend on frequency usually, but we include it in cache key if passed
  // We construct a simple cache key manually since it's not exactly an "instrument" with frequency
  const cacheKey = `drum-${type}-${duration}-${JSON.stringify(params)}`;
  
  if (cache.cacheExists(cacheKey)) {
    const cachedData = cache.loadCache(cacheKey);
    return new Float32Array(cachedData.buffer);
  }

  let buffer;
  const p = { ...params, duration }; // Ensure duration is passed

  switch (type.toLowerCase()) {
    case 'kick':
      buffer = generateKick(p, SAMPLE_RATE);
      break;
    case 'snare':
      buffer = generateSnare(p, SAMPLE_RATE);
      break;
    case 'hihat':
      buffer = generateHiHat(p, SAMPLE_RATE);
      break;
    default:
      throw new Error(`Unknown drum type: ${type}`);
  }

  cache.saveCache(cacheKey, buffer);
  return buffer;
}

import { generateNoiseAudio } from './audioGenerator.js';

const SAMPLE_RATE = 44100;

/**
 * Apply white noise effect
 * Generate a base snippet and loop it for the full duration
 */
export async function applyWhiteNoiseEffect(effect, duration) {
  const { volume, params } = effect;
  const {
    min_frequency_hz,
    max_frequency_hz,
    fade_in_seconds,
    fade_out_seconds
  } = params;

  // Generate a 60-second base snippet (cache-friendly)
  const snippetDuration = 60;
  const noiseSnippet = await generateNoiseAudio(
    'white_noise',
    min_frequency_hz,
    max_frequency_hz,
    snippetDuration,
    {} // No fade in snippet - apply to full buffer
  );

  // Create full-duration buffer by looping the snippet
  const totalSamples = Math.floor(duration * 44100);
  const snippetSamples = noiseSnippet.length;
  const noiseBuffer = new Float32Array(totalSamples);
  
  for (let i = 0; i < totalSamples; i++) {
    noiseBuffer[i] = noiseSnippet[i % snippetSamples] * volume;
  }

  // Apply fade in/out to the full buffer
  if (fade_in_seconds) {
    const fadeSamples = Math.floor(fade_in_seconds * 44100);
    for (let i = 0; i < Math.min(fadeSamples, totalSamples); i++) {
      noiseBuffer[i] *= i / fadeSamples;
    }
  }

  if (fade_out_seconds) {
    const fadeSamples = Math.floor(fade_out_seconds * 44100);
    const startFade = Math.max(0, totalSamples - fadeSamples);
    for (let i = startFade; i < totalSamples; i++) {
      const fadePos = (i - startFade) / fadeSamples;
      noiseBuffer[i] *= (1 - fadePos);
    }
  }

  return noiseBuffer;
}

/**
 * Apply pink noise effect
 * Generate a base snippet and loop it for the full duration
 */
export async function applyPinkNoiseEffect(effect, duration) {
  const { volume, params } = effect;
  const {
    min_frequency_hz,
    max_frequency_hz,
    modulation
  } = params;

  // Generate a 60-second base snippet (cache-friendly)
  const snippetDuration = 60;
  const noiseSnippet = await generateNoiseAudio(
    'pink_noise',
    min_frequency_hz,
    max_frequency_hz,
    snippetDuration,
    { modulation }
  );

  // Create full-duration buffer by looping the snippet
  const totalSamples = Math.floor(duration * 44100);
  const snippetSamples = noiseSnippet.length;
  const noiseBuffer = new Float32Array(totalSamples);
  
  for (let i = 0; i < totalSamples; i++) {
    noiseBuffer[i] = noiseSnippet[i % snippetSamples] * volume;
  }

  return noiseBuffer;
}

/**
 * Apply brown noise effect
 * Generate a base snippet and loop it for the full duration
 */
export async function applyBrownNoiseEffect(effect, duration) {
  const { volume, params } = effect;
  const {
    min_frequency_hz,
    max_frequency_hz
  } = params;

  // Generate a 60-second base snippet (cache-friendly)
  const snippetDuration = 60;
  const noiseSnippet = await generateNoiseAudio(
    'brown_noise',
    min_frequency_hz,
    max_frequency_hz,
    snippetDuration,
    {}
  );

  // Create full-duration buffer by looping the snippet
  const totalSamples = Math.floor(duration * 44100);
  const snippetSamples = noiseSnippet.length;
  const noiseBuffer = new Float32Array(totalSamples);
  
  for (let i = 0; i < totalSamples; i++) {
    noiseBuffer[i] = noiseSnippet[i % snippetSamples] * volume;
  }

  return noiseBuffer;
}

/**
 * Apply slow filter sweep effect
 * Note: volume parameter is ignored for filter effects (they filter, not attenuate)
 */
export function applySlowFilterSweep(audioBuffer, effect, duration) {
  const { params } = effect;
  const {
    min_cutoff_hz,
    max_cutoff_hz,
    sweep_duration_seconds,
    loop
  } = params;

  const result = new Float32Array(audioBuffer.length);
  const samplesPerSweep = Math.floor(sweep_duration_seconds * SAMPLE_RATE);

  for (let i = 0; i < audioBuffer.length; i++) {
    let sweepPos;
    if (loop) {
      sweepPos = (i % samplesPerSweep) / samplesPerSweep;
    } else {
      sweepPos = Math.min(1, i / samplesPerSweep);
    }

    // Calculate cutoff frequency for this sample
    const cutoffHz = min_cutoff_hz + (max_cutoff_hz - min_cutoff_hz) * sweepPos;
    
    // Simple low-pass filter approximation
    // This is a simplified implementation - for production use proper filter
    const alpha = 1 / (1 + (SAMPLE_RATE / (2 * Math.PI * cutoffHz)));
    
    // Apply filter (simplified one-pole low-pass)
    let filtered = audioBuffer[i];
    if (i > 0) {
      filtered = alpha * audioBuffer[i] + (1 - alpha) * result[i - 1];
    }
    
    result[i] = filtered;  // Don't multiply by volume - this is a filter, not gain!
  }

  return result;
}

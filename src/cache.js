import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as lamejs from '@breezystack/lamejs';

const CACHE_DIR = './cache';

// Ensure cache directory exists
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

/**
 * Generate a cache key from parameters
 */
function generateCacheKey(params) {
  const str = JSON.stringify(params);
  return crypto.createHash('md5').update(str).digest('hex');
}

/**
 * Get cache file path for a given key
 */
function getCachePath(key, extension = '.pcm') {
  return path.join(CACHE_DIR, `${key}${extension}`);
}

/**
 * Check if a cached file exists
 */
export function cacheExists(key, extension = '.pcm') {
  const cachePath = getCachePath(key, extension);
  return fs.existsSync(cachePath);
}

/**
 * Convert Float32Array to 16-bit PCM
 */
function floatTo16BitPCM(float32Array) {
  const int16Array = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }
  return int16Array;
}

/**
 * Convert 16-bit PCM to Float32Array
 */
function pcm16ToFloat(int16Array) {
  const float32Array = new Float32Array(int16Array.length);
  for (let i = 0; i < int16Array.length; i++) {
    float32Array[i] = int16Array[i] / (int16Array[i] < 0 ? 0x8000 : 0x7FFF);
  }
  return float32Array;
}

/**
 * Load cached audio data from PCM
 */
export function loadCache(key, extension = '.pcm') {
  const cachePath = getCachePath(key, extension);
  if (fs.existsSync(cachePath)) {
    // Load 16-bit PCM and convert to Float32Array
    const buffer = fs.readFileSync(cachePath);
    const int16Array = new Int16Array(buffer.buffer, buffer.byteOffset, buffer.length / 2);
    return pcm16ToFloat(int16Array);
  }
  return null;
}

/**
 * Save audio data to cache as 16-bit PCM
 */
export function saveCache(key, data, extension = '.pcm') {
  const cachePath = getCachePath(key, extension);
  
  // Convert Float32Array to 16-bit PCM (50% size reduction)
  let float32Data;
  if (data instanceof Float32Array) {
    float32Data = data;
  } else if (Buffer.isBuffer(data)) {
    const float32 = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
    float32Data = float32;
  } else {
    float32Data = new Float32Array(data);
  }
  
  const pcmData = floatTo16BitPCM(float32Data);
  const buffer = Buffer.from(pcmData.buffer);
  fs.writeFileSync(cachePath, buffer);
  return cachePath;
}

/**
 * Generate cache key for oscillator snippet
 */
export function getOscillatorCacheKey(waveform, frequency, duration, envelope) {
  return generateCacheKey({
    type: 'oscillator',
    waveform,
    frequency: Math.round(frequency * 100) / 100, // Round to avoid floating point issues
    duration: Math.round(duration * 100) / 100,
    envelope
  });
}

/**
 * Generate cache key for noise snippet
 */
export function getNoiseCacheKey(type, minFreq, maxFreq, duration, params = {}) {
  return generateCacheKey({
    type: `noise_${type}`,
    minFreq,
    maxFreq,
    duration: Math.round(duration * 100) / 100,
    ...params
  });
}

/**
 * Generate cache key for instrument sample
 */
export function getInstrumentCacheKey(instrument, frequency, duration, envelope) {
  return generateCacheKey({
    type: 'instrument',
    instrument,
    frequency: Math.round(frequency * 100) / 100,
    duration: Math.round(duration * 100) / 100,
    envelope
  });
}



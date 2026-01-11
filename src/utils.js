/**
 * Parse scale string (e.g., "c2major", "a3minor")
 * Returns base frequency and scale type
 */
export function parseScale(scaleStr) {
  // Format: notenoteheightminormajor
  // European notation: 'a' = 'h'
  const match = scaleStr.match(/^([a-h])(\d+)(major|minor)$/i);
  if (!match) {
    throw new Error(`Invalid scale format: ${scaleStr}`);
  }

  const [, note, octave, scaleType] = match;
  const noteLower = note.toLowerCase();
  
  // Convert European notation (h) to A
  const noteMap = {
    'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'h': 11, 'b': 11
  };
  
  const semitone = noteMap[noteLower];
  if (semitone === undefined) {
    throw new Error(`Invalid note: ${note}`);
  }

  // Calculate base frequency (A4 = 440Hz)
  const octaveNum = parseInt(octave, 10);
  const semitonesFromA4 = semitone + (octaveNum - 4) * 12;
  const baseFreq = 440 * Math.pow(2, semitonesFromA4 / 12);

  // Major scale intervals: 0, 2, 4, 5, 7, 9, 11
  // Minor scale intervals: 0, 2, 3, 5, 7, 8, 10
  const intervals = scaleType.toLowerCase() === 'major'
    ? [0, 2, 4, 5, 7, 9, 11]
    : [0, 2, 3, 5, 7, 8, 10];

  return { baseFreq, intervals, scaleType: scaleType.toLowerCase() };
}

/**
 * Convert tone number to frequency
 * Supports octave wrapping: tone 8 = tone 1 in next octave, tone 15 = tone 1 two octaves up
 */
export function toneToFrequency(tone, scale) {
  if (tone < 0) {
    return null; // Skip this tone (any negative value)
  }

  const { baseFreq, intervals } = scale;
  const scaleLength = intervals.length; // 7 for major/minor scales
  
  // Calculate octave offset and scale position
  const octaveOffset = Math.floor((tone - 1) / scaleLength);
  const toneIndex = ((tone - 1) % scaleLength);
  
  // Get semitones for this scale degree
  const semitones = intervals[toneIndex];
  
  // Add octave offset (12 semitones per octave)
  const totalSemitones = semitones + (octaveOffset * 12);
  
  return baseFreq * Math.pow(2, totalSemitones / 12);
}

/**
 * Convert beats to seconds
 */
export function beatsToSeconds(beats, bpm) {
  return (beats / bpm) * 60;
}

/**
 * Generate ADSR envelope values
 */
export function generateEnvelope(attack, decay, sustain, release, duration, sampleRate) {
  const attackSamples = Math.floor(attack * sampleRate);
  const decaySamples = Math.floor(decay * sampleRate);
  const sustainSamples = Math.floor(sustain * sampleRate);
  const releaseSamples = Math.floor(release * sampleRate);
  const totalSamples = Math.floor(duration * sampleRate);

  const envelope = new Float32Array(totalSamples);
  let sample = 0;

  // Attack phase
  for (let i = 0; i < attackSamples && sample < totalSamples; i++, sample++) {
    envelope[sample] = i / attackSamples;
  }

  // Decay phase
  // Sustain level: if decay is 0, sustain at full level; otherwise decay to 70%
  const sustainLevel = decaySamples > 0 ? 0.7 : 1.0;
  for (let i = 0; i < decaySamples && sample < totalSamples; i++, sample++) {
    const t = i / decaySamples;
    envelope[sample] = 1.0 - (1.0 - sustainLevel) * t;
  }

  // Sustain phase
  const sustainEnd = Math.min(totalSamples - releaseSamples, sample + sustainSamples);
  for (; sample < sustainEnd && sample < totalSamples; sample++) {
    envelope[sample] = sustainLevel;
  }

  // Release phase
  const releaseStart = sample;
  for (let i = 0; i < releaseSamples && sample < totalSamples; i++) {
    const t = i / releaseSamples;
    envelope[sample] = sustainLevel * (1.0 - t);
    sample++;
  }

  // Fill remaining samples with 0
  for (; sample < totalSamples; sample++) {
    envelope[sample] = 0;
  }

  return envelope;
}


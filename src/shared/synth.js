// Shared synthesizer logic for Node.js backend and Browser frontend

/**
 * Generate standard oscillator waveform
 */
export function generateWaveform(waveform, frequency, duration, sampleRate) {
  const samples = Math.floor(duration * sampleRate);
  const buffer = new Float32Array(samples);
  const phaseIncrement = (frequency * 2 * Math.PI) / sampleRate;

  let phase = 0;

  for (let i = 0; i < samples; i++) {
    let value = 0;

    switch (waveform.toLowerCase()) {
      case 'sine':
        value = Math.sin(phase);
        break;
      case 'triangle':
        value = (2 / Math.PI) * Math.asin(Math.sin(phase));
        break;
      case 'square':
        value = Math.sin(phase) > 0 ? 1 : -1;
        break;
      case 'sawtooth':
        value = (2 / Math.PI) * Math.atan(Math.tan(phase / 2));
        break;
      case 'supersaw':
        // Multiple detuned sawtooth waves
        for (let detune = -0.1; detune <= 0.1; detune += 0.05) {
          const detunedPhase = phase * (1 + detune);
          value += (2 / Math.PI) * Math.atan(Math.tan(detunedPhase / 2)) / 5;
        }
        break;
      default:
        value = Math.sin(phase);
    }

    buffer[i] = value;
    phase += phaseIncrement;
    if (phase > 2 * Math.PI) phase -= 2 * Math.PI;
  }

  return buffer;
}

/**
 * Generate ADSR Envelope array
 */
export function generateEnvelope(attack, decay, sustain, release, duration, sampleRate) {
  const totalSamples = Math.floor(duration * sampleRate);
  const envelope = new Float32Array(totalSamples);
  
  const attackSamples = Math.floor(attack * sampleRate);
  const decaySamples = Math.floor(decay * sampleRate);
  const releaseSamples = Math.floor(release * sampleRate);
  
  // Sustain level (fixed at 0.7 for now, or could be param)
  const sustainLevel = 0.7;
  
  // Calculate sustain duration
  // If sustain is huge, we hold until release
  let sustainSamples = totalSamples - attackSamples - decaySamples - releaseSamples;
  if (sustainSamples < 0) sustainSamples = 0;

  for (let i = 0; i < totalSamples; i++) {
    if (i < attackSamples) {
      // Attack
      envelope[i] = i / attackSamples;
    } else if (i < attackSamples + decaySamples) {
      // Decay
      const decayProgress = (i - attackSamples) / decaySamples;
      envelope[i] = 1.0 - (1.0 - sustainLevel) * decayProgress;
    } else if (i < totalSamples - releaseSamples) {
      // Sustain
      envelope[i] = sustainLevel;
    } else {
      // Release
      const releaseStart = totalSamples - releaseSamples;
      const releaseProgress = (i - releaseStart) / releaseSamples;
      envelope[i] = sustainLevel * (1.0 - releaseProgress);
    }
  }

  return envelope;
}

/**
 * Generate White Noise
 */
export function generateWhiteNoise(duration, sampleRate) {
  const samples = Math.floor(duration * sampleRate);
  const buffer = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    buffer[i] = (Math.random() * 2 - 1);
  }
  return buffer;
}

/**
 * Generate Pink Noise (1/f)
 */
export function generatePinkNoise(duration, sampleRate) {
  const samples = Math.floor(duration * sampleRate);
  const buffer = new Float32Array(samples);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  
  for (let i = 0; i < samples; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    buffer[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return buffer;
}

/**
 * Generate Brown Noise (1/f^2)
 */
export function generateBrownNoise(duration, sampleRate) {
  const samples = Math.floor(duration * sampleRate);
  const buffer = new Float32Array(samples);
  let lastOut = 0;
  
  for (let i = 0; i < samples; i++) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + (0.02 * white)) / 1.02;
    buffer[i] = lastOut * 3.5; // Compenstate for gain loss
  }
  return buffer;
}

/**
 * Generate Kick Drum
 * Sine wave with rapid frequency drop + amplitude envelope
 */
export function generateKick(params = {}, sampleRate) {
  const duration = params.duration || 0.5;
  const startFreq = params.startFreq || 150;
  const endFreq = params.endFreq || 10;
  const decay = params.decay || 0.3;
  
  const samples = Math.floor(duration * sampleRate);
  const buffer = new Float32Array(samples);
  
  let phase = 0;
  
  for (let i = 0; i < samples; i++) {
    const time = i / sampleRate;
    
    // Frequency sweep (exponential decay)
    const freq = endFreq + (startFreq - endFreq) * Math.exp(-time * 15);
    const phaseIncrement = (freq * 2 * Math.PI) / sampleRate;
    
    // Amplitude envelope
    const amplitude = Math.max(0, 1 - (time / decay));
    
    buffer[i] = Math.sin(phase) * amplitude;
    
    phase += phaseIncrement;
  }
  
  // Add a little click/noise at start
  const clickDuration = 0.002; // 2ms
  const clickSamples = Math.floor(clickDuration * sampleRate);
  for (let i = 0; i < clickSamples; i++) {
    buffer[i] += (Math.random() * 2 - 1) * 0.3;
  }
  
  return buffer;
}

/**
 * Generate Snare Drum
 * Tone + Noise
 */
export function generateSnare(params = {}, sampleRate) {
  const duration = params.duration || 0.3;
  const toneFreq = params.toneFreq || 200;
  const noiseMix = params.noiseMix !== undefined ? params.noiseMix : 0.7; // 0-1 (mostly noise)
  
  const samples = Math.floor(duration * sampleRate);
  const buffer = new Float32Array(samples);
  
  let phase = 0;
  const phaseIncrement = (toneFreq * 2 * Math.PI) / sampleRate;
  
  for (let i = 0; i < samples; i++) {
    const time = i / sampleRate;
    
    // 1. Tonal body (sine/triangle)
    const toneVal = Math.sin(phase);
    const toneEnv = Math.exp(-time * 15); // Fast decay
    
    // 2. Noise rattle
    const noiseVal = Math.random() * 2 - 1;
    const noiseEnv = Math.exp(-time * 8); // Slower decay
    
    // Mix
    const val = ((toneVal * toneEnv * (1 - noiseMix)) + (noiseVal * noiseEnv * noiseMix));
    
    buffer[i] = val;
    phase += phaseIncrement;
  }
  
  return buffer;
}

/**
 * Generate Hi-Hat
 * High-pass filtered noise/metal
 */
export function generateHiHat(params = {}, sampleRate) {
  const duration = params.duration || 0.1;
  const closed = params.closed !== false; // true = closed (short), false = open (long)
  const decayTime = closed ? 0.05 : 0.3;
  
  const samples = Math.floor(duration * sampleRate);
  const buffer = new Float32Array(samples);
  
  // Metallic noise (square waves at random high freqs)
  // Simplified: White noise + High Pass Filter
  // 6 square oscs
  const oscs = [200, 300, 400, 600, 800, 1000].map(f => ({
    phase: 0,
    inc: (f * 2 * Math.PI) / sampleRate
  }));
  
  // Simple high pass filter state
  let x1 = 0; 
  let y1 = 0;
  const alpha = 0.5; // rough HPF
  
  for (let i = 0; i < samples; i++) {
    const time = i / sampleRate;
    
    // Generate metallic noise base
    let noise = (Math.random() * 2 - 1);
    
    // High pass filter
    const input = noise;
    const output = alpha * (y1 + input - x1);
    x1 = input;
    y1 = output;
    
    // Amplitude envelope
    const env = Math.exp(-time / decayTime);
    
    buffer[i] = output * env;
  }
  
  return buffer;
}


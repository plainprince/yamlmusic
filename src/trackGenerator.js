import { parseScale, toneToFrequency, beatsToSeconds } from './utils.js';
import { generateOscillatorAudio, generateInstrumentAudio } from './audioGenerator.js';

const SAMPLE_RATE = 44100;

/**
 * Generate audio for a single track
 */
export async function generateTrack(track, musicConfig) {
  const { bpm, duration_seconds, loop: musicLoop } = musicConfig;
  const totalDuration = duration_seconds * musicLoop;
  
  const {
    name,
    notes,
    frequencies,
    waveform,
    instrument,
    volume,
    envelope,
    timing
  } = track;

  // Parse scale if using tones
  let scale = null;
  if (notes && notes.scale) {
    scale = parseScale(notes.scale);
  }

  // Get frequencies (support both top-level and inside notes object)
  const trackFrequencies = [];
  if (frequencies) {
    trackFrequencies.push(...frequencies);
  } else if (notes && notes.frequencies) {
    // Support frequencies inside notes object (AI often generates this)
    trackFrequencies.push(...notes.frequencies);
  } else if (notes && notes.tones) {
    for (const tone of notes.tones) {
      const freq = toneToFrequency(tone, scale);
      if (freq !== null) {
        trackFrequencies.push(freq);
      }
    }
  } else {
    throw new Error(`Track ${name} must have either frequencies or tones+scale`);
  }

  if (trackFrequencies.length === 0) {
    throw new Error(`Track ${name} has no valid frequencies`);
  }

  // Validate waveform or instrument
  if (!waveform && !instrument) {
    throw new Error(`Track ${name} must have either waveform or instrument`);
  }

  // Calculate timing
  const noteDuration = timing.note_duration_seconds;
  const startTime = beatsToSeconds(timing.start_beats || 0, bpm);
  const trackLoop = timing.loop === 0 ? Infinity : timing.loop || 1;

  // Generate audio buffer for entire track duration
  const totalSamples = Math.floor(totalDuration * SAMPLE_RATE);
  const trackBuffer = new Float32Array(totalSamples);

  // Generate notes
  let currentTime = startTime;
  let loopCount = 0;
  let frequencyIndex = 0;

  while (currentTime < totalDuration) {
    // Check if we've exceeded the loop count (unless infinite)
    // A "loop" completes after playing all frequencies once
    if (trackLoop !== Infinity && loopCount >= trackLoop) {
      break;
    }

    // Get current frequency
    const frequency = trackFrequencies[frequencyIndex];
    
    // Generate note audio
    let noteAudio;
    if (waveform) {
      noteAudio = await generateOscillatorAudio(
        waveform,
        frequency,
        noteDuration,
        envelope || {}
      );
    } else if (instrument) {
      noteAudio = await generateInstrumentAudio(
        instrument,
        frequency,
        noteDuration,
        envelope || {}
      );
    }

    // Mix into track buffer
    const startSample = Math.floor(currentTime * SAMPLE_RATE);
    const noteSamples = noteAudio.length;
    
    for (let i = 0; i < noteSamples && (startSample + i) < totalSamples; i++) {
      trackBuffer[startSample + i] += noteAudio[i] * volume;
    }

    // Advance to next note
    currentTime += noteDuration;
    frequencyIndex++;
    
    // If we've played all frequencies, that's one loop complete
    if (frequencyIndex >= trackFrequencies.length) {
      frequencyIndex = 0;
      loopCount++;
    }
  }

  return trackBuffer;
}


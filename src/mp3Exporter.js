import fs from 'fs';
import * as lamejs from '@breezystack/lamejs';

const SAMPLE_RATE = 44100;

/**
 * Convert Float32Array audio to 16-bit PCM
 */
function floatTo16BitPCM(float32Array) {
  const int16Array = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    // Clamp to [-1, 1] and convert to 16-bit integer
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }
  return int16Array;
}

/**
 * Convert stereo buffers to interleaved format
 */
function interleaveStereo(left, right) {
  const length = Math.min(left.length, right.length);
  const interleaved = new Int16Array(length * 2);
  for (let i = 0; i < length; i++) {
    interleaved[i * 2] = left[i];
    interleaved[i * 2 + 1] = right[i];
  }
  return interleaved;
}

/**
 * Export audio buffers to MP3 file
 */
export function exportToMP3(leftBuffer, rightBuffer, outputPath) {
  // Convert to 16-bit PCM
  const left16 = floatTo16BitPCM(leftBuffer);
  const right16 = floatTo16BitPCM(rightBuffer);
  
  // Interleave stereo channels
  const samples = interleaveStereo(left16, right16);
  
  // Create MP3 encoder
  const mp3encoder = new lamejs.Mp3Encoder(2, SAMPLE_RATE, 128); // 2 channels, 44.1kHz, 128kbps
  const sampleBlockSize = 1152; // MP3 frame size
  const mp3Data = [];
  
  // Encode in blocks
  for (let i = 0; i < samples.length; i += sampleBlockSize * 2) {
    const leftChunk = left16.subarray(i / 2, i / 2 + sampleBlockSize);
    const rightChunk = right16.subarray(i / 2, i / 2 + sampleBlockSize);
    
    // Pad if necessary
    const leftPadded = new Int16Array(sampleBlockSize);
    const rightPadded = new Int16Array(sampleBlockSize);
    leftPadded.set(leftChunk);
    rightPadded.set(rightChunk);
    
    const mp3buf = mp3encoder.encodeBuffer(leftPadded, rightPadded);
    if (mp3buf.length > 0) {
      mp3Data.push(mp3buf);
    }
  }
  
  // Flush encoder
  const mp3buf = mp3encoder.flush();
  if (mp3buf.length > 0) {
    mp3Data.push(mp3buf);
  }
  
  // Write to file
  // Convert Int8Array to Buffer for each chunk
  const buffers = mp3Data.map(data => Buffer.from(data.buffer || data));
  const buffer = Buffer.concat(buffers);
  fs.writeFileSync(outputPath, buffer);
  
  return outputPath;
}


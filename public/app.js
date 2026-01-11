import { generateKick, generateSnare, generateHiHat } from './shared/synth.js';

let audioContext = null;
let config = null;
let isPlaying = false;
let isPaused = false;
let scheduledNodes = [];
let masterGain = null;
let audioBufferCache = new Map(); // Cache for generated audio buffers

// Lookahead time in seconds
const LOOKAHEAD = 0.5; // How far ahead to schedule
const CHECK_INTERVAL = 100; // How often to check in ms

let timerID = null;
let audioStartTime = 0;
let pausedTime = 0; // Time when paused
let trackStates = []; // Stores state for each track
let analyser = null;
let animationFrameId = null;

const fileInput = document.getElementById('fileInput');
const playBtn = document.getElementById('playBtn');
const stopBtn = document.getElementById('stopBtn');
const status = document.getElementById('status');
const info = document.getElementById('info');
const tracksList = document.getElementById('tracksList');
const effectsList = document.getElementById('effectsList');
const volumeControl = document.getElementById('volumeControl');
const volumeSlider = document.getElementById('volumeSlider');
const volumeValue = document.getElementById('volumeValue');
const positionControl = document.getElementById('positionControl');
const positionSlider = document.getElementById('positionSlider');
const positionValue = document.getElementById('positionValue');
const yamlDisplay = document.getElementById('yamlDisplay');
const logDiv = document.getElementById('log');
const oscilloscopeCanvas = document.getElementById('oscilloscope');
const waveformCanvas = document.getElementById('waveform');
const spectrogramCanvas = document.getElementById('spectrogram');
const oscilloscopeContainer = document.getElementById('oscilloscopeContainer');
const oscilloscopeCtx = oscilloscopeCanvas.getContext('2d', { willReadFrequently: true });
const waveformCtx = waveformCanvas.getContext('2d', { willReadFrequently: true });
const spectrogramCtx = spectrogramCanvas.getContext('2d', { willReadFrequently: true });

let yamlText = ''; // Store the original YAML text
let totalDurationSeconds = 0; // Store total duration for position slider
let isUserSeeking = false; // Flag to prevent update loops
let currentVolume = 1.0; // Track volume for visualization scaling
let smoothedMaxAmplitude = 0.1; // Smoothed maximum amplitude for consistent scaling (time domain)
let smoothedMaxFrequency = 10; // Smoothed maximum frequency value for consistent scaling (frequency domain)

function log(message) {
  logDiv.style.display = 'block';
  logDiv.textContent += message + '\n';
  logDiv.scrollTop = logDiv.scrollHeight;
}

// Parse scale
function parseScale(scaleStr) {
	const match = scaleStr.match(/^([a-g]h?)(\d+)(major|minor)$/i);
	if (!match) throw new Error(`Invalid scale: ${scaleStr}`);

	let note = match[1].toUpperCase();
	if (note === 'H') note = 'B';
	const octave = parseInt(match[2]);
	const type = match[3].toLowerCase();

	const noteToSemitone = {
		'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11
	};

	const baseSemitone = noteToSemitone[note];
	const baseFreq = 440 * Math.pow(2, (baseSemitone + (octave - 4) * 12 - 9) / 12);

	const intervals = type === 'major'
		? [0, 2, 4, 5, 7, 9, 11]
		: [0, 2, 3, 5, 7, 8, 10];

	return { baseFreq, intervals };
}

// Convert tone to frequency
function toneToFrequency(tone, scale) {
	if (tone < 0) return null;

	const scaleLength = scale.intervals.length;
	const octaveOffset = Math.floor((tone - 1) / scaleLength);
	const toneIndex = ((tone - 1) % scaleLength);
	const semitones = scale.intervals[toneIndex];
	const totalSemitones = semitones + (octaveOffset * 12);

	return scale.baseFreq * Math.pow(2, totalSemitones / 12);
}

// Prepare track frequencies
function getTrackFrequencies(track) {
	const { notes } = track;
	let scale = null;
	if (notes && notes.scale) {
		scale = parseScale(notes.scale);
	}

	const frequencies = [];
	if (notes.frequencies) {
		// Filter out -1 values (rests) - keep them as null so scheduler can skip
		for (const freq of notes.frequencies) {
			frequencies.push(freq === -1 ? null : freq);
		}
	} else if (notes.tones && scale) {
		for (const tone of notes.tones) {
			const freq = toneToFrequency(tone, scale);
			if (freq !== null) frequencies.push(freq);
		}
	}
	return frequencies;
}

// Convert Float32Array to AudioBuffer
function createAudioBuffer(data, sampleRate) {
  const buffer = audioContext.createBuffer(1, data.length, sampleRate);
  buffer.copyToChannel(data, 0);
  return buffer;
}

// Get or generate drum buffer
function getDrumBuffer(instrument, duration, params = {}) {
  const cacheKey = `drum-${instrument}-${duration}-${JSON.stringify(params)}`;
  
  if (audioBufferCache.has(cacheKey)) {
    return audioBufferCache.get(cacheKey);
  }
  
  let data;
  const p = { ...params, duration };
  
  try {
    switch (instrument.toLowerCase()) {
      case 'kick':
        data = generateKick(p, audioContext.sampleRate);
        break;
      case 'snare':
        data = generateSnare(p, audioContext.sampleRate);
        break;
      case 'hihat':
        data = generateHiHat(p, audioContext.sampleRate);
        break;
      default:
        return null;
    }
    
    const buffer = createAudioBuffer(data, audioContext.sampleRate);
    audioBufferCache.set(cacheKey, buffer);
    return buffer;
  } catch (e) {
    console.error("Error generating drum buffer:", e);
    return null;
  }
}

// Schedule a single note
function scheduleNote(frequency, waveform, instrument, startTime, duration, envelope, volume) {
	// If it's a drum instrument, use buffer playback
	if (instrument && ['kick', 'snare', 'hihat'].includes(instrument.toLowerCase())) {
		const buffer = getDrumBuffer(instrument, duration, envelope);
		if (buffer) {
			const source = audioContext.createBufferSource();
			source.buffer = buffer;
			
			const gainNode = audioContext.createGain();
			gainNode.gain.value = volume;
			
			source.connect(gainNode);
			gainNode.connect(masterGain);
			
			const now = audioContext.currentTime;
			// If starting in past, offset
			if (startTime < now) {
				const offset = now - startTime;
				if (offset < buffer.duration) {
					source.start(now, offset);
					source.stop(now + buffer.duration - offset);
          
           // Add to scheduled nodes for cleanup
           scheduledNodes.push({ osc: source, gainNode, stopTime: now + buffer.duration - offset });
				}
			} else {
				source.start(startTime);
				source.stop(startTime + buffer.duration);
        
        // Add to scheduled nodes for cleanup
        scheduledNodes.push({ osc: source, gainNode, stopTime: startTime + buffer.duration });
			}
			return;
		}
	}

	// Allow frequencies below 20Hz for bass (don't cut them out)
	// Only prevent extremely low frequencies that could cause issues
	if (frequency < 10) {
		frequency = 10;
	}
	
	const osc = audioContext.createOscillator();
	const gainNode = audioContext.createGain();

	// Set waveform - ensure it's a valid type
	const validWaveforms = ['sine', 'square', 'sawtooth', 'triangle'];
	if (waveform === 'supersaw') {
		osc.type = 'sawtooth';
	} else if (validWaveforms.includes(waveform)) {
		osc.type = waveform;
	} else {
		osc.type = 'sine'; // Default fallback
	}
	
	osc.frequency.value = frequency;

	// ADSR envelope - properly handle sustain
	const attack = Math.min(envelope.attack_seconds || 0.01, duration * 0.3);
	const decay = Math.min(envelope.decay_seconds || 0, duration * 0.2);
	const release = Math.min(envelope.release_seconds || 0.1, duration * 0.3);
	
	// Sustain duration should be the note duration minus attack, decay, and release
	// But if sustain_seconds is explicitly set and very long (like 9999), it means "hold the note"
	const explicitSustain = envelope.sustain_seconds || 0;
	let sustainDuration;
	if (explicitSustain > 1000) {
		// Very long sustain means hold for the entire note duration
		sustainDuration = Math.max(0, duration - attack - decay - release);
	} else {
		sustainDuration = Math.min(explicitSustain, duration - attack - decay - release);
	}
	
	const sustainLevel = 0.8; // Sustain amplitude level

	// Apply envelope relative to startTime
	// Handle notes starting in the past (e.g. after seek)
	const currentTime = audioContext.currentTime;
	const now = startTime;
	
	// If the note starts in the past, we need to jump to the correct envelope state
	if (now < currentTime) {
		const elapsed = currentTime - now;
		
		if (elapsed < attack) {
			// In attack phase
			const currentVal = volume * (elapsed / attack);
			gainNode.gain.setValueAtTime(currentVal, currentTime);
			gainNode.gain.linearRampToValueAtTime(volume, now + attack);
			// Continue with decay...
			if (decay > 0) {
				gainNode.gain.linearRampToValueAtTime(volume * sustainLevel, now + attack + decay);
			} else {
				gainNode.gain.setValueAtTime(volume * sustainLevel, now + attack);
			}
		} else if (elapsed < attack + decay) {
			// In decay phase
			// Approximation: just jump to sustain level to be safe/simple, or calculate linear interp
			const decayProgress = (elapsed - attack) / decay;
			const currentVal = volume - (volume * (1 - sustainLevel) * decayProgress);
			gainNode.gain.setValueAtTime(currentVal, currentTime);
			gainNode.gain.linearRampToValueAtTime(volume * sustainLevel, now + attack + decay);
		} else if (elapsed < attack + decay + sustainDuration) {
			// In sustain phase
			gainNode.gain.setValueAtTime(volume * sustainLevel, currentTime);
		} else {
			// In release phase or ended
			// If we are here, the note should probably be ending soon
			const releaseProgress = (elapsed - (attack + decay + sustainDuration)) / release;
			const currentVal = (volume * sustainLevel) * (1 - releaseProgress);
			if (currentVal > 0) {
				gainNode.gain.setValueAtTime(currentVal, currentTime);
			}
		}
	} else {
		// Normal future scheduling
		gainNode.gain.setValueAtTime(0, now);
		
		// Attack
		gainNode.gain.linearRampToValueAtTime(volume, now + attack);
		
		// Decay to sustain level
		if (decay > 0) {
			gainNode.gain.linearRampToValueAtTime(volume * sustainLevel, now + attack + decay);
		} else {
			gainNode.gain.setValueAtTime(volume * sustainLevel, now + attack);
		}
	}
	
	// Hold sustain level
	const sustainStart = now + attack + decay;
	const releaseStart = sustainStart + sustainDuration;
	
	// Only schedule these if they are in the future relative to currentTime
	if (releaseStart > currentTime) {
		gainNode.gain.setValueAtTime(volume * sustainLevel, releaseStart);
	}
	
	// Release
	const noteEnd = releaseStart + release;
	if (noteEnd > currentTime) {
		gainNode.gain.linearRampToValueAtTime(0, noteEnd);
	}

	osc.connect(gainNode);
	gainNode.connect(masterGain);

	osc.start(startTime < currentTime ? currentTime : startTime);
	osc.stop(noteEnd + 0.1); // Small buffer to avoid clicks

	// Add to active nodes list for stopping, but we need to clean this up periodically
	const node = { osc, gainNode, stopTime: noteEnd };
	scheduledNodes.push(node);

	// Clean up finished nodes
	if (scheduledNodes.length > 200) {
		const currentTime = audioContext.currentTime;
		scheduledNodes = scheduledNodes.filter(n => n.stopTime > currentTime);
	}
}

// Format time as D:HH:MM:SS or HH:MM:SS or MM:SS
function formatTime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  
  if (days > 0) {
    return `${days}d ${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  } else if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  } else {
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }
}

// Update position slider
function updatePosition() {
	if (!isPlaying || isUserSeeking) return;

	const elapsed = audioContext.currentTime - audioStartTime;
	const progress = Math.min(1, elapsed / totalDurationSeconds);

	positionSlider.value = progress * 100;
	positionValue.textContent = `${formatTime(elapsed)} of ${formatTime(totalDurationSeconds)}`;
}

// Seek to position
function seekToPosition(progress) {
	if (!isPlaying) return;

	const targetTime = progress * totalDurationSeconds;

	// Stop all currently playing notes
	scheduledNodes.forEach(({ osc, gainNode }) => {
		try {
			if (osc) osc.stop();
			if (gainNode) gainNode.disconnect();
		} catch (e) { }
	});
	scheduledNodes = [];

	// Reset audio start time to "skip" forward
	const currentAudioTime = audioContext.currentTime;
	audioStartTime = currentAudioTime - targetTime;

	// Reset all track states to the new position
	config.tracks.forEach((track, index) => {
		const state = trackStates[index];
		if (!state) return;
		
		const bpm = config.music.bpm || 60;
		const beatDuration = 60 / bpm;
		const startDelay = (track.timing.start_beats || 0) * beatDuration;
		const noteDuration = track.timing.note_duration_seconds || 1;

		// Calculate which note we should be at
		const trackElapsed = Math.max(0, targetTime - startDelay);
		const noteIndex = Math.floor(trackElapsed / noteDuration);

		state.nextNoteTime = audioStartTime + startDelay + (noteIndex * noteDuration);
		state.freqIndex = noteIndex % state.frequencies.length;
		state.loopCount = Math.floor(noteIndex / state.frequencies.length);
	});

	log(`Seeked to ${formatTime(targetTime)}`);
}

// The core scheduler loop
function scheduler() {
	if (!isPlaying || isPaused) return;

	const currentTime = audioContext.currentTime;
	const scheduleUntil = currentTime + LOOKAHEAD;

	// Update position display
	updatePosition();

	// Schedule tracks
	config.tracks.forEach((track, index) => {
		const state = trackStates[index];
		if (!state.frequencies || state.frequencies.length === 0) return;

		// While the next note for this track is within our scheduling window
		while (state.nextNoteTime < scheduleUntil) {

			// Check limits
			if (state.totalDuration && (state.nextNoteTime - audioStartTime) >= state.totalDuration) break;
			if (state.trackLoop !== Infinity && state.loopCount >= state.trackLoop) break;

			const duration = track.timing.note_duration_seconds || 1;
			const noteEnd = state.nextNoteTime + duration;

			// Schedule if note is in the future OR if it started in the past but is still active (active note on seek/resume)
			if (noteEnd > currentTime) {
				// Schedule the current note
				const frequency = state.frequencies[state.freqIndex];
				
				// Skip if frequency is null (rest/skip marker)
				if (frequency !== null && frequency !== undefined) {
					scheduleNote(
						frequency,
						track.waveform || 'sine',
						track.instrument,
						state.nextNoteTime,
						duration,
						track.envelope || {},
						track.volume || 0.5
					);
				}
			}

			// Advance state for next note
			state.nextNoteTime += duration;
			state.freqIndex = (state.freqIndex + 1) % state.frequencies.length;

			if (state.freqIndex === 0) {
				state.loopCount++;
			}
		}
	});

	// Schedule next check
	timerID = setTimeout(scheduler, CHECK_INTERVAL);
}

// Play or resume music
function play() {
	if (!config) return;
	
	// If paused, resume
	if (isPaused) {
		isPaused = false;
		
		// Calculate how long we were paused and adjust audioStartTime
		const pauseDuration = audioContext.currentTime - pausedTime;
		audioStartTime += pauseDuration;
		
		// Adjust all track states
		trackStates.forEach(state => {
			state.nextNoteTime += pauseDuration;
		});
		
		playBtn.textContent = 'Pause';
		updateStatus('Playing...');
		log('Resumed playback');
		
		scheduler(); // Resume the scheduler
		drawVisualizations(); // Resume visualizations
		return;
	}
	
	if (isPlaying) return;

	log('=== Starting LIVE playback ===');
	logDiv.textContent = '';

	// Create audio context with higher sample rate if possible
	const AudioContextClass = window.AudioContext || window.webkitAudioContext;
	audioContext = new AudioContextClass({
		latencyHint: 'playback',
		sampleRate: 48000 // Higher sample rate for better quality
	});
	
	log(`Audio Context: ${audioContext.sampleRate}Hz`);

	masterGain = audioContext.createGain();
	currentVolume = parseFloat(volumeSlider.value) / 100; // Initialize volume (slider is 0-200, we want 0-2)
	masterGain.gain.value = currentVolume;

	// Add analyser for oscilloscope
	analyser = audioContext.createAnalyser();
	analyser.fftSize = 2048;
	analyser.smoothingTimeConstant = 0.85;

	// Add a compressor to prevent distortion and improve overall sound
	const compressor = audioContext.createDynamicsCompressor();
	compressor.threshold.setValueAtTime(-24, audioContext.currentTime);
	compressor.knee.setValueAtTime(30, audioContext.currentTime);
	compressor.ratio.setValueAtTime(12, audioContext.currentTime);
	compressor.attack.setValueAtTime(0.003, audioContext.currentTime);
	compressor.release.setValueAtTime(0.25, audioContext.currentTime);

	masterGain.connect(analyser);
	analyser.connect(compressor);
	compressor.connect(audioContext.destination);

	isPlaying = true;
	isPaused = false;
	playBtn.textContent = 'Pause';
	stopBtn.disabled = false;
	updateStatus('Playing Live...');

	const loopCount = (config.music.loop === 0 || config.music.loop === undefined) ? 1 : config.music.loop;
	totalDurationSeconds = config.music.duration_seconds * loopCount;

	audioStartTime = audioContext.currentTime + 0.1; // Small start delay

	// Show and reset position slider
	positionControl.style.display = 'block';
	positionSlider.value = 0;
	positionValue.textContent = `0:00 of ${formatTime(totalDurationSeconds)}`;
	
	// Show oscilloscope and visualizations
	oscilloscopeContainer.style.display = 'block';
	setupOscilloscope();
	setupWaveform();
	setupSpectrogram();
	drawVisualizations();

  // Initialize state for each track
  trackStates = config.tracks.map(track => {
    const bpm = config.music.bpm || 60;
    const beatDuration = 60 / bpm;
    const startDelay = (track.timing.start_beats || 0) * beatDuration;
    
    return {
      frequencies: getTrackFrequencies(track),
      nextNoteTime: audioStartTime + startDelay,
      freqIndex: 0,
      loopCount: 0,
      trackLoop: track.timing.loop === 0 ? Infinity : (track.timing.loop || 1),
      totalDuration: totalDurationSeconds // Global duration limit
    };
  });

	log(`Total duration: ${totalDurationSeconds}s`);
	log('Starting scheduler loop...');

	scheduler(); // Start the loop

	// Auto-stop after duration
	setTimeout(() => {
		if (isPlaying) {
			log('=== Playback finished ===');
			stop();
		}
	}, (totalDurationSeconds + 1) * 1000);
}

// Setup canvas with high DPI
function setupCanvas(canvas, ctx) {
	const rect = canvas.getBoundingClientRect();
	const dpr = window.devicePixelRatio || 1;
	
	canvas.width = rect.width * dpr;
	canvas.height = rect.height * dpr;
	
	// Don't scale context - work in physical pixels for maximum resolution
	ctx.imageSmoothingEnabled = false;
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	
	canvas.logicalWidth = rect.width;
	canvas.logicalHeight = rect.height;
}

// Setup oscilloscope canvas
function setupOscilloscope() {
	setupCanvas(oscilloscopeCanvas, oscilloscopeCtx);
}

// Setup waveform canvas
function setupWaveform() {
	setupCanvas(waveformCanvas, waveformCtx);
}

// Setup spectrogram canvas
function setupSpectrogram() {
	const rect = spectrogramCanvas.getBoundingClientRect();
	const dpr = window.devicePixelRatio || 1;
	
	// Set canvas to maximum physical resolution
	spectrogramCanvas.width = rect.width * dpr;
	spectrogramCanvas.height = rect.height * dpr;
	
	// Don't scale the context - work directly in physical pixels for maximum resolution
	spectrogramCtx.imageSmoothingEnabled = false;
	
	spectrogramCanvas.logicalWidth = rect.width;
	spectrogramCanvas.logicalHeight = rect.height;
	
	// Clear spectrogram at full resolution
	spectrogramCtx.fillStyle = '#000';
	spectrogramCtx.fillRect(0, 0, spectrogramCanvas.width, spectrogramCanvas.height);
}

// Draw all visualizations
function drawVisualizations() {
	if (!analyser || !isPlaying || isPaused) {
		if (animationFrameId) {
			cancelAnimationFrame(animationFrameId);
			animationFrameId = null;
		}
		return;
	}

	animationFrameId = requestAnimationFrame(drawVisualizations);
	
	drawOscilloscope();
	drawWaveform();
	drawSpectrogram();
}

// Draw 2D oscilloscope (Lissajous pattern)
function drawOscilloscope() {
	if (!analyser) return;

	const bufferLength = analyser.frequencyBinCount;
	const dataArray = new Uint8Array(bufferLength);
	analyser.getByteTimeDomainData(dataArray);

	// Use physical size for high resolution
	const width = oscilloscopeCanvas.width; // Physical pixels
	const height = oscilloscopeCanvas.height; // Physical pixels
	const dpr = window.devicePixelRatio || 1;
	const logicalWidth = oscilloscopeCanvas.logicalWidth || (width / dpr);
	const logicalHeight = oscilloscopeCanvas.logicalHeight || (height / dpr);
	const centerX = width / 2;
	const centerY = height / 2;

	// Fade out previous frame instead of clearing (creates trailing effect)
	oscilloscopeCtx.fillStyle = 'rgba(0, 0, 0, 0.15)';
	oscilloscopeCtx.fillRect(0, 0, width, height);

	// Find maximum amplitude in current frame
	let currentMaxAmplitude = 0;
	for (let i = 0; i < bufferLength; i++) {
		const amplitude = Math.abs(dataArray[i] / 128.0 - 1.0);
		if (amplitude > currentMaxAmplitude) {
			currentMaxAmplitude = amplitude;
		}
	}
	
	// Smooth the maximum amplitude over time for consistent scaling (exponential moving average)
	smoothedMaxAmplitude = smoothedMaxAmplitude * 0.95 + currentMaxAmplitude * 0.05;
	const maxAmplitude = Math.max(smoothedMaxAmplitude, 0.01); // Use smoothed value, minimum 0.01
	
	// Calculate single scale factor based on maximum amplitude - apply uniformly to all points
	// Use logical dimensions for scale calculation, then convert to physical pixels
	const baseScale = Math.min(logicalWidth, logicalHeight) * 0.45;
	const targetMaxSize = baseScale * 0.9;
	const logicalScale = Math.min(targetMaxSize / maxAmplitude, baseScale * 3); // Single scale factor for everything
	const scale = logicalScale * dpr; // Convert to physical pixels

	// Draw 2D Lissajous pattern (green) at high resolution
	oscilloscopeCtx.lineWidth = 1.5 * dpr;
	oscilloscopeCtx.strokeStyle = '#0f0';
	
	// Use phase-delayed samples to create proper 2D pattern
	const delay = Math.floor(bufferLength / 8); // 1/8 buffer delay for good separation
	const step = 3; // Sample every 3rd point
	
	// Collect points with interpolation at full physical resolution
	const points = [];
	for (let i = 0; i < bufferLength - delay; i += step) {
		const x = (dataArray[i] / 128.0 - 1.0);
		const y = (dataArray[i + delay] / 128.0 - 1.0);
		
		// Scale to physical pixels
		points.push({
			x: centerX + x * scale,
			y: centerY + y * scale
		});
	}
	
	// Draw smooth curve with interpolation that wraps around edges
	if (points.length > 2) {
		oscilloscopeCtx.beginPath();
		oscilloscopeCtx.moveTo(points[0].x, points[0].y);
		
		for (let i = 1; i < points.length - 2; i++) {
			// Catmull-Rom spline interpolation for smooth curves
			const p0 = points[Math.max(0, i - 1)];
			const p1 = points[i];
			const p2 = points[Math.min(points.length - 1, i + 1)];
			const p3 = points[Math.min(points.length - 1, i + 2)];
			
			// Draw curve segments
			for (let t = 0; t <= 1; t += 0.2) {
				const t2 = t * t;
				const t3 = t2 * t;
				
				// Catmull-Rom interpolation
				let x = 0.5 * (
					2 * p1.x + 
					(-p0.x + p2.x) * t +
					(2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
					(-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3
				);
				let y = 0.5 * (
					2 * p1.y + 
					(-p0.y + p2.y) * t +
					(2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
					(-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3
				);
				
				// Clamp to canvas bounds instead of wrapping
				x = Math.max(0, Math.min(width, x));
				y = Math.max(0, Math.min(height, y));
				
				// Round to pixel for crisp rendering
				oscilloscopeCtx.lineTo(Math.round(x), Math.round(y));
			}
		}
		
		oscilloscopeCtx.stroke();
	}
	
	// Draw center dot for reference at high resolution
	oscilloscopeCtx.fillStyle = '#0f0';
	oscilloscopeCtx.beginPath();
	oscilloscopeCtx.arc(centerX, centerY, 2 * dpr, 0, Math.PI * 2);
	oscilloscopeCtx.fill();
}

// Draw waveform (time domain)
function drawWaveform() {
	if (!analyser) return;
	
	const bufferLength = analyser.frequencyBinCount;
	const dataArray = new Uint8Array(bufferLength);
	analyser.getByteTimeDomainData(dataArray);
	
	const width = waveformCanvas.width; // Physical pixels
	const height = waveformCanvas.height; // Physical pixels
	const dpr = window.devicePixelRatio || 1;
	
	// Find maximum amplitude in current frame
	let currentMaxAmplitude = 0;
	for (let i = 0; i < bufferLength; i++) {
		const amplitude = Math.abs(dataArray[i] / 128.0 - 1.0);
		if (amplitude > currentMaxAmplitude) {
			currentMaxAmplitude = amplitude;
		}
	}
	
	// Use the same smoothed maximum from oscilloscope for consistent scaling
	const maxAmplitude = Math.max(smoothedMaxAmplitude, 0.01);
	
	// Calculate single vertical scale factor - apply uniformly to all points
	const targetMaxAmplitude = 0.9; // Target 90% of height
	const verticalScale = Math.min(targetMaxAmplitude / maxAmplitude, 1.0);
	
	// Clear
	waveformCtx.fillStyle = '#000';
	waveformCtx.fillRect(0, 0, width, height);
	
	// Draw waveform at high resolution
	waveformCtx.lineWidth = 1.5 * dpr;
	waveformCtx.strokeStyle = '#0f0';
	waveformCtx.beginPath();
	
	// Use less horizontal scale - sample fewer points
	const horizontalStep = Math.max(1, Math.floor(bufferLength / (width * 0.5))); // Less horizontal scale
	const sliceWidth = width / (bufferLength / horizontalStep);
	let x = 0;
	
	for (let i = 0; i < bufferLength; i += horizontalStep) {
		const v = (dataArray[i] / 128.0 - 1.0) * verticalScale;
		const y = (height / 2) + (v * height / 2);
		
		if (i === 0) {
			waveformCtx.moveTo(x, y);
		} else {
			waveformCtx.lineTo(x, y);
		}
		
		x += sliceWidth;
	}
	
	waveformCtx.stroke();
}

// Draw spectrogram (frequency domain, scrolling)
function drawSpectrogram() {
	if (!analyser) return;
	
	const bufferLength = analyser.frequencyBinCount;
	const dataArray = new Uint8Array(bufferLength);
	analyser.getByteFrequencyData(dataArray);
	
	// Use physical dimensions for maximum resolution
	const width = spectrogramCanvas.width; // Physical pixel width (already scaled by DPR)
	const height = spectrogramCanvas.height; // Physical pixel height (already scaled by DPR)
	const dpr = window.devicePixelRatio || 1;
	
	// Scroll spectrogram left by copying image data (scroll by 1 physical pixel)
	const scrollAmount = 1;
	if (width > scrollAmount) {
		const imageData = spectrogramCtx.getImageData(scrollAmount, 0, width - scrollAmount, height);
		spectrogramCtx.putImageData(imageData, 0, 0);
	}
	
	// Find maximum value in current frame
	let currentMaxValue = 0;
	for (let i = 0; i < bufferLength; i++) {
		if (dataArray[i] > currentMaxValue) {
			currentMaxValue = dataArray[i];
		}
	}
	
	// Smooth the maximum frequency value over time for consistent scaling
	smoothedMaxFrequency = smoothedMaxFrequency * 0.95 + currentMaxValue * 0.05;
	const maxValue = Math.max(smoothedMaxFrequency, 10); // Use smoothed value, minimum 10
	
	// Calculate single scale factor - apply uniformly to all frequency bins
	// Normalize to 80% of smoothed max to prevent saturation
	const targetMax = maxValue * 0.8;
	const scaleFactor = targetMax > 10 ? 255 / targetMax : 1;
	
	// Draw new column on the right at maximum resolution
	// Only use lower half of frequency spectrum (more interesting for music)
	const displayBins = Math.floor(bufferLength / 2);
	
	// Draw at full physical resolution - one pixel per frequency bin (or multiple bins per pixel if needed)
	const barWidth = 1; // 1 physical pixel wide
	const binHeight = height / displayBins; // Height per frequency bin in physical pixels
	
	for (let i = 0; i < displayBins; i++) {
		const rawValue = dataArray[i];
		// Apply dynamic scaling
		const scaledValue = rawValue * scaleFactor;
		const percent = Math.min(scaledValue / 255, 1.0);
		
		// Y position in physical pixels (flip so low frequencies are at bottom)
		const y = Math.floor(height - ((i + 1) / displayBins) * height);
		const barHeight = Math.ceil(binHeight) + 1; // Height of bar in physical pixels (+1 to avoid gaps)
		
		// Color based on intensity with logarithmic scaling for better visibility
		if (percent > 0.01) { // Only draw if there's signal
			// Use logarithmic scaling for better dynamic range
			const logPercent = Math.log10(percent * 9 + 1) / Math.log10(10);
			const hue = 120; // Green
			const saturation = 100;
			const lightness = 10 + logPercent * 70; // 10-80% lightness with logarithmic scaling
			
			spectrogramCtx.fillStyle = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
			// Draw at full physical resolution (rightmost column)
			spectrogramCtx.fillRect(width - 1, y, barWidth, barHeight);
		} else {
			// Draw black for no signal
			spectrogramCtx.fillStyle = '#000';
			spectrogramCtx.fillRect(width - 1, y, barWidth, barHeight);
		}
	}
}

// Pause playback
function pause() {
	if (!isPlaying || isPaused) return;

	isPaused = true;
	pausedTime = audioContext.currentTime;

	clearTimeout(timerID);

	// Suspend audio context to pause all sounds
	if (audioContext && audioContext.state === 'running') {
		audioContext.suspend();
	}

	playBtn.textContent = 'Resume';
	updateStatus('Paused');
	log('Paused playback');
}

// Stop playback completely
function stop() {
	if (!isPlaying && !isPaused) return;

	clearTimeout(timerID);

	scheduledNodes.forEach(({ osc, gainNode }) => {
		try {
			if (osc) osc.stop();
			if (gainNode) gainNode.disconnect();
		} catch (e) { }
	});

	scheduledNodes = [];
	trackStates = [];

	if (audioContext) {
		audioContext.close();
		audioContext = null;
	}

	// Stop visualizations
	if (animationFrameId) {
		cancelAnimationFrame(animationFrameId);
		animationFrameId = null;
	}

	// Clear all canvases
	if (oscilloscopeCtx) {
		oscilloscopeCtx.fillStyle = '#000';
		oscilloscopeCtx.fillRect(0, 0, oscilloscopeCanvas.logicalWidth || oscilloscopeCanvas.width, oscilloscopeCanvas.logicalHeight || oscilloscopeCanvas.height);
	}
	if (waveformCtx) {
		waveformCtx.fillStyle = '#000';
		waveformCtx.fillRect(0, 0, waveformCanvas.logicalWidth || waveformCanvas.width, waveformCanvas.logicalHeight || waveformCanvas.height);
	}
	if (spectrogramCtx) {
		spectrogramCtx.fillStyle = '#000';
		spectrogramCtx.fillRect(0, 0, spectrogramCanvas.logicalWidth || spectrogramCanvas.width, spectrogramCanvas.logicalHeight || spectrogramCanvas.height);
	}

	analyser = null;
	isPlaying = false;
	isPaused = false;
	playBtn.textContent = 'Play';
	playBtn.disabled = false;
	stopBtn.disabled = true;
	updateStatus('Stopped');

	// Reset position slider
	positionSlider.value = 0;
	positionValue.textContent = `0:00 of ${formatTime(totalDurationSeconds)}`;
}

function updateStatus(message) {
	status.textContent = message;
}

function loadYAML(text) {
	try {
		yamlText = text; // Store original YAML
		config = jsyaml.load(text);

		if (!config.music) {
			throw new Error('Invalid YAML: missing music section');
		}

		// Display YAML
		yamlDisplay.style.display = 'block';
		yamlDisplay.textContent = text;

		info.style.display = 'block';
		volumeControl.style.display = 'block';
		document.getElementById('musicName').textContent = config.music.name || 'Untitled';
		document.getElementById('musicDuration').textContent = `${config.music.duration_seconds}s`;
		document.getElementById('musicBPM').textContent = config.music.bpm || 60;

		const loopCount = (config.music.loop === 0 || config.music.loop === undefined) ? 1 : config.music.loop;
		document.getElementById('musicLoop').textContent = loopCount;
		document.getElementById('trackCount').textContent = config.tracks ? config.tracks.length : 0;

		// Display tracks
		if (config.tracks) {
			tracksList.style.display = 'block';
			tracksList.innerHTML = '<h3>Tracks</h3>' + config.tracks.map(track => {
				const toneInfo = track.notes?.tones ? `Tones: ${track.notes.tones.join(', ')}` :
					track.notes?.frequencies ? `Freq: ${track.notes.frequencies.join(', ')}Hz` : '';
				return `
          <div class="track-item">
            <strong>${track.name}</strong><br>
            <small>${toneInfo} | Vol: ${(track.volume * 100).toFixed(0)}%</small>
          </div>
        `;
			}).join('');
		}

		// Display effects
		if (config.effects && config.effects.length > 0) {
			effectsList.style.display = 'block';
			effectsList.innerHTML = '<h3>Effects</h3>' + config.effects.map(effect => {
				return `
          <div class="track-item">
            <strong>${effect.type}</strong><br>
            <small>Vol: ${(effect.volume * 100).toFixed(0)}%</small>
          </div>
        `;
			}).join('');
		}

		playBtn.disabled = false;
		updateStatus('Ready to play');

	} catch (err) {
		updateStatus(`Error: ${err.message}`);
		console.error(err);
	}
}

fileInput.addEventListener('change', (e) => {
	const file = e.target.files[0];
	if (!file) return;

	// Reset everything before loading new file
	if (isPlaying || isPaused) {
		stop();
	}
	
	// Hide visualizations
	oscilloscopeContainer.style.display = 'none';
	
	// Clear log
	logDiv.textContent = '';
	logDiv.style.display = 'none';
	
	// Reset position slider
	positionControl.style.display = 'none';
	positionSlider.value = 0;
	positionValue.textContent = '0:00 / 0:00';
	
	// Reset config
	config = null;
	yamlText = '';
	totalDurationSeconds = 0;
	
	// Clear audio buffer cache
	audioBufferCache.clear();
	
	updateStatus('Loading...');

	const reader = new FileReader();
	reader.onload = (e) => loadYAML(e.target.result);
	reader.onerror = () => updateStatus('Failed to read file');
	reader.readAsText(file);
});

playBtn.addEventListener('click', () => {
	if (isPaused || !isPlaying) {
		play();
		if (audioContext && audioContext.state === 'suspended') {
			audioContext.resume();
		}
	} else {
		pause();
	}
});

stopBtn.addEventListener('click', stop);

volumeSlider.addEventListener('input', (e) => {
	const value = parseFloat(e.target.value);
	volumeValue.textContent = `${Math.round(value)}%`;
	// Use linear scaling for volume (0-200 maps to 0-2, but display as 0-200%)
	currentVolume = value / 100; // 0-200 slider value becomes 0-2.0 gain
	if (masterGain && audioContext) {
		masterGain.gain.setTargetAtTime(currentVolume, audioContext.currentTime, 0.01); // Smooth transition
	}
});

positionSlider.addEventListener('mousedown', () => {
	isUserSeeking = true;
});

positionSlider.addEventListener('input', (e) => {
	const progress = parseFloat(e.target.value) / 100;
	const position = progress * totalDurationSeconds;
	positionValue.textContent = `${formatTime(position)} of ${formatTime(totalDurationSeconds)}`;
});

positionSlider.addEventListener('mouseup', () => {
	isUserSeeking = false;
	const progress = parseFloat(positionSlider.value) / 100;
	seekToPosition(progress);
});

positionSlider.addEventListener('change', (e) => {
	const progress = parseFloat(e.target.value) / 100;
	seekToPosition(progress);
	isUserSeeking = false;
});

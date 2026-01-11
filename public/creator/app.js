import { generateKick, generateSnare, generateHiHat } from '../shared/synth.js';

let audioContext = null;
let masterGain = null;

// Play Around Mode State
let keyboardMapping = {};
let activeKeys = new Set();
let currentOctave = 4; // C4 is default octave
let envelopeSettings = {
	attack: 0.01,
	decay: 0.1,
	sustain: 0.7,
	release: 0.3
};

// Initialize
document.addEventListener('DOMContentLoaded', () => {
	setupPlayMode();
});

// ========== PLAY AROUND MODE ==========

function setupPlayMode() {
	// Initialize keyboard mapping with all keys unmapped
	const allKeys = {
		// Numbers row
		'1': null, '2': null, '3': null, '4': null, '5': null, '6': null, '7': null, '8': null, '9': null, '0': null,
		// Top row
		'q': null, 'w': null, 'e': null, 'r': null, 't': null, 'y': null, 'u': null, 'i': null, 'o': null, 'p': null,
		// Middle row
		'a': null, 's': null, 'd': null, 'f': null, 'g': null, 'h': null, 'j': null, 'k': null, 'l': null,
		// Bottom row
		'z': null, 'x': null, 'c': null, 'v': null, 'b': null, 'n': null, 'm': null
	};
	
	// Set default mappings
	const defaultMapping = {
		'1': { type: 'instrument', instrument: 'kick', volume: 0.8 },
		'2': { type: 'instrument', instrument: 'snare', volume: 0.8 },
		'3': { type: 'instrument', instrument: 'hihat', volume: 0.8 },
		'q': { type: 'waveform', waveform: 'piano', baseNote: 'C', volume: 0.5 },
		'w': { type: 'waveform', waveform: 'piano', baseNote: 'D', volume: 0.5 },
		'e': { type: 'waveform', waveform: 'piano', baseNote: 'E', volume: 0.5 },
		'r': { type: 'waveform', waveform: 'piano', baseNote: 'F', volume: 0.5 },
		't': { type: 'waveform', waveform: 'piano', baseNote: 'G', volume: 0.5 },
		'y': { type: 'waveform', waveform: 'piano', baseNote: 'A', volume: 0.5 },
		'u': { type: 'waveform', waveform: 'piano', baseNote: 'B', volume: 0.5 },
		'i': { type: 'waveform', waveform: 'piano', baseNote: 'C', volume: 0.5 },
		'a': { type: 'waveform', waveform: 'triangle', baseNote: 'C', volume: 0.5 },
		's': { type: 'waveform', waveform: 'triangle', baseNote: 'D', volume: 0.5 },
		'd': { type: 'waveform', waveform: 'triangle', baseNote: 'E', volume: 0.5 },
		'f': { type: 'waveform', waveform: 'triangle', baseNote: 'F', volume: 0.5 },
		'g': { type: 'waveform', waveform: 'triangle', baseNote: 'G', volume: 0.5 },
		'h': { type: 'waveform', waveform: 'triangle', baseNote: 'A', volume: 0.5 },
		'j': { type: 'waveform', waveform: 'triangle', baseNote: 'B', volume: 0.5 },
		'k': { type: 'waveform', waveform: 'triangle', baseNote: 'C', volume: 0.5 },
		'z': { type: 'waveform', waveform: 'sine', baseNote: 'C', volume: 0.5 },
		'x': { type: 'waveform', waveform: 'sine', baseNote: 'D', volume: 0.5 },
		'c': { type: 'waveform', waveform: 'sine', baseNote: 'E', volume: 0.5 },
		'v': { type: 'waveform', waveform: 'sine', baseNote: 'F', volume: 0.5 },
		'b': { type: 'waveform', waveform: 'sine', baseNote: 'G', volume: 0.5 },
		'n': { type: 'waveform', waveform: 'sine', baseNote: 'A', volume: 0.5 },
		'm': { type: 'waveform', waveform: 'sine', baseNote: 'B', volume: 0.5 }
	};
	
	keyboardMapping = { ...allKeys, ...defaultMapping };
	renderKeyboardMapping();
	updatePlayStatus();

	// Keyboard event listeners
	document.addEventListener('keydown', (e) => {
		const key = e.key.toLowerCase();
		
		// Octave controls
		if (key === '+' || key === '=') {
			currentOctave = Math.min(8, currentOctave + 1);
			renderKeyboardMapping();
			updatePlayStatus();
			e.preventDefault();
			return;
		} else if (key === '-' || key === '_') {
			currentOctave = Math.max(1, currentOctave - 1);
			renderKeyboardMapping();
			updatePlayStatus();
			e.preventDefault();
			return;
		}
		
		// Envelope controls (using bracket keys)
		if (key === '[') {
			const step = e.shiftKey ? 0.01 : (e.altKey || e.metaKey ? 0.1 : 0.05);
			envelopeSettings.attack = Math.max(0, envelopeSettings.attack - step);
			updatePlayStatus();
			e.preventDefault();
			return;
		} else if (key === ']') {
			const step = e.shiftKey ? 0.01 : (e.altKey || e.metaKey ? 0.1 : 0.05);
			envelopeSettings.attack = Math.min(2, envelopeSettings.attack + step);
			updatePlayStatus();
			e.preventDefault();
			return;
		} else if (key === ';') {
			const step = e.shiftKey ? 0.01 : (e.altKey || e.metaKey ? 0.1 : 0.05);
			envelopeSettings.release = Math.max(0, envelopeSettings.release - step);
			updatePlayStatus();
			e.preventDefault();
			return;
		} else if (key === "'") {
			const step = e.shiftKey ? 0.01 : (e.altKey || e.metaKey ? 0.1 : 0.05);
			envelopeSettings.release = Math.min(2, envelopeSettings.release + step);
			updatePlayStatus();
			e.preventDefault();
			return;
		}
		
		if (keyboardMapping[key] && !activeKeys.has(key)) {
			activeKeys.add(key);
			playSound(keyboardMapping[key]);
		}
	});

	document.addEventListener('keyup', (e) => {
		const key = e.key.toLowerCase();
		activeKeys.delete(key);
	});
}

function updatePlayStatus() {
	const status = document.getElementById('playStatus');
	status.innerHTML = `Octave: ${currentOctave} | Envelope: A=${envelopeSettings.attack.toFixed(2)}s D=${envelopeSettings.decay.toFixed(2)}s S=${envelopeSettings.sustain.toFixed(2)} R=${envelopeSettings.release.toFixed(2)}s`;
	drawEnvelopeVisualization();
}

function drawEnvelopeVisualization() {
	const canvas = document.getElementById('envelopeCanvas');
	if (!canvas) return;
	
	const ctx = canvas.getContext('2d');
	const width = canvas.width;
	const height = canvas.height;
	
	// Clear
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, width, height);
	
	// Draw grid
	ctx.strokeStyle = '#ddd';
	ctx.lineWidth = 1;
	for (let i = 0; i <= 10; i++) {
		const y = (height / 10) * i;
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(width, y);
		ctx.stroke();
	}
	
	// Draw envelope
	const attack = envelopeSettings.attack;
	const decay = envelopeSettings.decay;
	const sustain = envelopeSettings.sustain;
	const release = envelopeSettings.release;
	const totalDuration = attack + decay + release;
	
	// Scale to fit canvas
	const scaleX = width / Math.max(totalDuration, 1);
	const scaleY = height;
	
	ctx.strokeStyle = '#007bff';
	ctx.lineWidth = 2;
	ctx.beginPath();
	
	// Attack phase
	const attackX = attack * scaleX;
	ctx.moveTo(0, height);
	ctx.lineTo(attackX, 0);
	
	// Decay phase
	const decayX = (attack + decay) * scaleX;
	const sustainY = height - (sustain * scaleY);
	ctx.lineTo(decayX, sustainY);
	
	// Sustain phase (hold)
	const sustainEndX = decayX + (totalDuration * 0.3 * scaleX);
	ctx.lineTo(sustainEndX, sustainY);
	
	// Release phase
	ctx.lineTo(width, height);
	
	ctx.stroke();
	
	// Labels
	ctx.fillStyle = '#000';
	ctx.font = '12px Arial';
	ctx.fillText('Attack', attackX / 2, height - 5);
	ctx.fillText('Decay', (attackX + decayX) / 2, sustainY - 5);
	ctx.fillText('Release', (sustainEndX + width) / 2, height - 5);
}

function renderKeyboardMapping() {
	const container = document.getElementById('keyboardMapping');
	container.innerHTML = '';
	
	// Group keys by row
	const rows = {
		'Numbers': ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
		'Top Row': ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
		'Middle Row': ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
		'Bottom Row': ['z', 'x', 'c', 'v', 'b', 'n', 'm']
	};
	
	for (const [rowName, keys] of Object.entries(rows)) {
		const rowDiv = document.createElement('div');
		rowDiv.className = 'keyboard-row';
		
		const rowLabel = document.createElement('div');
		rowLabel.className = 'keyboard-row-label';
		rowLabel.textContent = rowName + ':';
		rowDiv.appendChild(rowLabel);
		
		const rowKeys = document.createElement('div');
		rowKeys.className = 'keyboard-row-keys';
		
		for (const key of keys) {
			const config = keyboardMapping[key];
			const item = document.createElement('button');
			item.className = 'key-mapping-item';
			item.dataset.key = key;
			
			if (!config) {
				item.textContent = `${key.toUpperCase()}: (unmapped)`;
				item.classList.add('unmapped');
			} else if (config.type === 'instrument') {
				const vol = config.volume !== undefined ? ` @${config.volume.toFixed(1)}x` : '';
				item.textContent = `${key.toUpperCase()}: ${config.instrument}${vol}`;
			} else {
				const freq = getNoteFrequency(config.baseNote, currentOctave);
				const vol = config.volume !== undefined ? ` @${config.volume.toFixed(1)}x` : '';
				item.textContent = `${key.toUpperCase()}: ${config.waveform} (${config.baseNote}${currentOctave})${vol}`;
			}
			
			item.addEventListener('click', () => {
				openKeyMappingDialog(key, config);
			});
			
			rowKeys.appendChild(item);
		}
		
		rowDiv.appendChild(rowKeys);
		container.appendChild(rowDiv);
	}
}

function openKeyMappingDialog(key, currentConfig) {
	const dialog = document.createElement('div');
	dialog.className = 'mapping-dialog';
	dialog.innerHTML = `
		<div class="mapping-dialog-content">
			<h3>Configure Key: ${key.toUpperCase()}</h3>
			<div class="form-group">
				<label>Type:</label>
				<select id="mappingType">
					<option value="none">Unmapped</option>
					<option value="instrument" ${currentConfig?.type === 'instrument' ? 'selected' : ''}>Instrument</option>
					<option value="waveform" ${currentConfig?.type === 'waveform' ? 'selected' : ''}>Waveform</option>
				</select>
			</div>
			<div id="instrumentOptions" class="mapping-options" style="display: ${currentConfig?.type === 'instrument' ? 'block' : 'none'};">
				<div class="form-group">
					<label>Instrument:</label>
					<select id="instrumentType">
						<option value="kick" ${currentConfig?.instrument === 'kick' ? 'selected' : ''}>Kick</option>
						<option value="snare" ${currentConfig?.instrument === 'snare' ? 'selected' : ''}>Snare</option>
						<option value="hihat" ${currentConfig?.instrument === 'hihat' ? 'selected' : ''}>HiHat</option>
						<option value="piano" ${currentConfig?.instrument === 'piano' ? 'selected' : ''}>Piano</option>
					</select>
				</div>
				<div class="form-group">
					<label>Loudness (0.0-4.0):</label>
					<input type="number" id="instrumentVolume" min="0" max="4" step="0.1" value="${currentConfig?.volume !== undefined ? currentConfig.volume : 0.8}">
				</div>
			</div>
			<div id="waveformOptions" class="mapping-options" style="display: ${currentConfig?.type === 'waveform' ? 'block' : 'none'};">
				<div class="form-group">
					<label>Waveform:</label>
					<select id="waveformType">
						<option value="sine" ${currentConfig?.waveform === 'sine' ? 'selected' : ''}>Sine</option>
						<option value="triangle" ${currentConfig?.waveform === 'triangle' ? 'selected' : ''}>Triangle</option>
						<option value="square" ${currentConfig?.waveform === 'square' ? 'selected' : ''}>Square</option>
						<option value="sawtooth" ${currentConfig?.waveform === 'sawtooth' ? 'selected' : ''}>Sawtooth</option>
						<option value="supersaw" ${currentConfig?.waveform === 'supersaw' ? 'selected' : ''}>Supersaw</option>
						<option value="piano" ${currentConfig?.waveform === 'piano' ? 'selected' : ''}>Piano</option>
					</select>
				</div>
				<div class="form-group">
					<label>Note:</label>
					<select id="waveformNote">
						<option value="C" ${currentConfig?.baseNote === 'C' ? 'selected' : ''}>C</option>
						<option value="C#" ${currentConfig?.baseNote === 'C#' ? 'selected' : ''}>C#</option>
						<option value="D" ${currentConfig?.baseNote === 'D' ? 'selected' : ''}>D</option>
						<option value="D#" ${currentConfig?.baseNote === 'D#' ? 'selected' : ''}>D#</option>
						<option value="E" ${currentConfig?.baseNote === 'E' ? 'selected' : ''}>E</option>
						<option value="F" ${currentConfig?.baseNote === 'F' ? 'selected' : ''}>F</option>
						<option value="F#" ${currentConfig?.baseNote === 'F#' ? 'selected' : ''}>F#</option>
						<option value="G" ${currentConfig?.baseNote === 'G' ? 'selected' : ''}>G</option>
						<option value="G#" ${currentConfig?.baseNote === 'G#' ? 'selected' : ''}>G#</option>
						<option value="A" ${currentConfig?.baseNote === 'A' ? 'selected' : ''}>A</option>
						<option value="A#" ${currentConfig?.baseNote === 'A#' ? 'selected' : ''}>A#</option>
						<option value="B" ${currentConfig?.baseNote === 'B' ? 'selected' : ''}>B</option>
					</select>
				</div>
				<div class="form-group">
					<label>Loudness (0.0-4.0):</label>
					<input type="number" id="waveformVolume" min="0" max="4" step="0.1" value="${currentConfig?.volume !== undefined ? currentConfig.volume : 0.5}">
				</div>
			</div>
			<div class="form-group">
				<button id="saveMapping" class="btn-primary">Save</button>
				<button id="cancelMapping" class="btn-secondary">Cancel</button>
			</div>
		</div>
	`;
	
	document.body.appendChild(dialog);
	
	const typeSelect = dialog.querySelector('#mappingType');
	const instrumentOptions = dialog.querySelector('#instrumentOptions');
	const waveformOptions = dialog.querySelector('#waveformOptions');
	
	typeSelect.addEventListener('change', () => {
		instrumentOptions.style.display = typeSelect.value === 'instrument' ? 'block' : 'none';
		waveformOptions.style.display = typeSelect.value === 'waveform' ? 'block' : 'none';
	});
	
	dialog.querySelector('#saveMapping').addEventListener('click', () => {
		const type = typeSelect.value;
		
		if (type === 'none') {
			keyboardMapping[key] = null;
		} else if (type === 'instrument') {
			keyboardMapping[key] = {
				type: 'instrument',
				instrument: dialog.querySelector('#instrumentType').value,
				volume: parseFloat(dialog.querySelector('#instrumentVolume').value) || 0.8
			};
		} else if (type === 'waveform') {
			keyboardMapping[key] = {
				type: 'waveform',
				waveform: dialog.querySelector('#waveformType').value,
				baseNote: dialog.querySelector('#waveformNote').value,
				volume: parseFloat(dialog.querySelector('#waveformVolume').value) || 0.5
			};
		}
		
		renderKeyboardMapping();
		document.body.removeChild(dialog);
	});
	
	dialog.querySelector('#cancelMapping').addEventListener('click', () => {
		document.body.removeChild(dialog);
	});
	
	// Close on background click
	dialog.addEventListener('click', (e) => {
		if (e.target === dialog) {
			document.body.removeChild(dialog);
		}
	});
}

function getNoteFrequency(note, octave) {
	const noteFreqs = {
		'C': 16.35, 'C#': 17.32,
		'D': 18.35, 'D#': 19.45,
		'E': 20.60,
		'F': 21.83, 'F#': 23.12,
		'G': 24.50, 'G#': 25.96,
		'A': 27.50, 'A#': 29.14,
		'B': 30.87
	};
	const baseFreq = noteFreqs[note] || noteFreqs['C'];
	return baseFreq * Math.pow(2, octave);
}

function initAudioContext() {
	if (!audioContext) {
		audioContext = new (window.AudioContext || window.webkitAudioContext)();
		masterGain = audioContext.createGain();
		masterGain.gain.value = 0.5;
		masterGain.connect(audioContext.destination);
	}
}

function playSound(config) {
	if (!audioContext) initAudioContext();
	if (audioContext.state === 'suspended') {
		audioContext.resume();
	}

	if (!config) return; // Unmapped key
	
	const volume = config.volume !== undefined ? config.volume : (config.type === 'instrument' ? 0.8 : 0.5);
	
	if (config.type === 'instrument') {
		playDrum(config.instrument, volume);
	} else {
		const frequency = getNoteFrequency(config.baseNote, currentOctave);
		playWaveform(config.waveform, frequency, volume);
	}
}

function playDrum(instrument, volume = 0.8) {
	const duration = instrument === 'hihat' ? 0.1 : 0.5;
	let data;
	
	try {
		switch (instrument) {
			case 'kick':
				data = generateKick({ duration, startFreq: 150, endFreq: 50, decay: 0.3 }, audioContext.sampleRate);
				break;
			case 'snare':
				data = generateSnare({ duration, toneFreq: 200, noiseMix: 0.7 }, audioContext.sampleRate);
				break;
			case 'hihat':
				data = generateHiHat({ duration, closed: true }, audioContext.sampleRate);
				break;
			case 'piano':
				// Piano is handled as waveform, but allow it here too
				const freq = getNoteFrequency('C', currentOctave);
				playWaveform('piano', freq, volume);
				return;
		}
		
		const buffer = audioContext.createBuffer(1, data.length, audioContext.sampleRate);
		buffer.copyToChannel(data, 0);
		
		const gainNode = audioContext.createGain();
		gainNode.gain.value = volume;
		
		const source = audioContext.createBufferSource();
		source.buffer = buffer;
		source.connect(gainNode);
		gainNode.connect(masterGain);
		source.start();
	} catch (e) {
		console.error('Error playing instrument:', e);
	}
}

function playWaveform(waveform, frequency, volume = 0.5) {
	const osc = audioContext.createOscillator();
	const gainNode = audioContext.createGain();
	
	if (waveform === 'piano') {
		// Use multiple oscillators for piano-like sound
		const osc1 = audioContext.createOscillator();
		const osc2 = audioContext.createOscillator();
		const osc3 = audioContext.createOscillator();
		
		osc1.type = 'sine';
		osc1.frequency.value = frequency;
		osc2.type = 'sine';
		osc2.frequency.value = frequency * 2;
		osc3.type = 'sine';
		osc3.frequency.value = frequency * 3;
		
		const gain1 = audioContext.createGain();
		const gain2 = audioContext.createGain();
		const gain3 = audioContext.createGain();
		
		gain1.gain.value = 1.0;
		gain2.gain.value = 0.5;
		gain3.gain.value = 0.25;
		
		const masterGainNode = audioContext.createGain();
		const now = audioContext.currentTime;
		const attack = envelopeSettings.attack;
		const decay = envelopeSettings.decay;
		const sustain = envelopeSettings.sustain;
		const release = envelopeSettings.release;
		const duration = attack + decay + release;
		
		// Apply ADSR envelope with instant stop
		masterGainNode.gain.setValueAtTime(0, now);
		masterGainNode.gain.linearRampToValueAtTime(1, now + attack);
		masterGainNode.gain.linearRampToValueAtTime(sustain, now + attack + decay);
		masterGainNode.gain.setValueAtTime(sustain, now + attack + decay);
		masterGainNode.gain.linearRampToValueAtTime(0, now + duration);
		
		osc1.connect(gain1);
		osc2.connect(gain2);
		osc3.connect(gain3);
		gain1.connect(masterGainNode);
		gain2.connect(masterGainNode);
		gain3.connect(masterGainNode);
		masterGainNode.connect(masterGain);
		
		osc1.start();
		osc2.start();
		osc3.start();
		osc1.stop(now + duration);
		osc2.stop(now + duration);
		osc3.stop(now + duration);
	} else {
		osc.type = waveform;
		osc.frequency.value = frequency;
		
		const now = audioContext.currentTime;
		const duration = envelopeSettings.attack + envelopeSettings.decay + envelopeSettings.release;
		const baseVolume = waveform === 'triangle' ? 0.6 : 0.3; // Make triangle louder
		const finalVolume = baseVolume * volume;
		
		// Apply ADSR envelope
		gainNode.gain.setValueAtTime(0, now);
		gainNode.gain.linearRampToValueAtTime(finalVolume, now + envelopeSettings.attack);
		gainNode.gain.linearRampToValueAtTime(finalVolume * envelopeSettings.sustain, now + envelopeSettings.attack + envelopeSettings.decay);
		gainNode.gain.linearRampToValueAtTime(0, now + duration);
		
		osc.connect(gainNode);
		gainNode.connect(masterGain);
		
		osc.start();
		osc.stop(now + duration);
	}
}

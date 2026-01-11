#!/usr/bin/env node

import { program } from 'commander';
import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import * as colors from 'yoctocolors';
import { generateTrack } from './src/trackGenerator.js';
import { applyWhiteNoiseEffect, applyPinkNoiseEffect, applyBrownNoiseEffect } from './src/effects.js';
import { mixAudio } from './src/mixing.js';
import { exportToMP3 } from './src/mp3Exporter.js';

const DEBUG = process.env.DEBUG === '1' || process.env.DEBUG === 'true';

function debug(...args) {
  if (DEBUG) {
    console.log(colors.gray('[DEBUG]'), ...args);
  }
}

function info(...args) {
  console.log(colors.blue('[INFO]'), ...args);
}

function success(...args) {
  console.log(colors.green('[SUCCESS]'), ...args);
}

function error(...args) {
  console.error(colors.red('[ERROR]'), ...args);
}

function warn(...args) {
  console.warn(colors.yellow('[WARN]'), ...args);
}

program
  .name('yamlmusic')
  .description('Generate sleeping music from YAML configuration')
  .argument('<input.yaml>', 'Input YAML file')
  .option('-o, --output <file>', 'Output MP3 file (default: output-timestamp.mp3)')
  .action(async (inputFile, options) => {
    try {
      // Generate timestamp (milliseconds since epoch)
      const timestamp = Date.now();
      
      // Load and parse YAML
      info(`Loading ${inputFile}...`);
      const yamlContent = fs.readFileSync(inputFile, 'utf8');
      const config = yaml.load(yamlContent);
      debug('Config loaded:', JSON.stringify(config, null, 2));
      
      // Rename input file (move, not copy)
      const inputDir = path.dirname(inputFile);
      const inputBasename = path.basename(inputFile, path.extname(inputFile));
      const timestampedInput = path.join(inputDir, `${inputBasename}-${timestamp}.yaml`);
      fs.renameSync(inputFile, timestampedInput);
      info(`Renamed input to ${timestampedInput}`);
      
      // Validate config
      if (!config.music) {
        throw new Error('Missing music configuration');
      }
      
      const { duration_seconds, bpm, loop } = config.music;
      // loop: 0 means play once (no repeat), loop: 1 means play once, loop: 2 means play twice
      // Default to 1 if not specified
      const loopCount = (loop === 0 || loop === undefined) ? 1 : loop;
      const totalDuration = duration_seconds * loopCount;
      
      info(`Generating ${totalDuration} seconds of audio...`);
      info(`BPM: ${bpm}, Duration per loop: ${duration_seconds}s, Loops: ${loopCount}`);
      debug(`Total samples: ${Math.floor(totalDuration * 44100)}`);
      
      // Generate tracks
      const trackBuffers = [];
      if (config.tracks && config.tracks.length > 0) {
        info(`Generating ${config.tracks.length} tracks...`);
        for (let i = 0; i < config.tracks.length; i++) {
          const track = config.tracks[i];
          console.log(`  [${i + 1}/${config.tracks.length}] ${track.name}`);
          debug(`Track config:`, JSON.stringify(track, null, 2));
          const trackBuffer = await generateTrack(track, config.music);
          debug(`Track buffer length: ${trackBuffer.length} samples`);
          let max = 0;
          for (let i = 0; i < trackBuffer.length; i++) {
            const abs = Math.abs(trackBuffer[i]);
            if (abs > max) max = abs;
          }
          debug(`Track peak amplitude: ${max.toFixed(4)}`);
          trackBuffers.push(trackBuffer);
        }
      }
      
      // Generate effects
      const effects = [];
      if (config.effects && config.effects.length > 0) {
        info(`Generating ${config.effects.length} effects...`);
        for (let i = 0; i < config.effects.length; i++) {
          const effect = config.effects[i];
          console.log(`  [${i + 1}/${config.effects.length}] ${effect.type}`);
          debug(`Effect config:`, JSON.stringify(effect, null, 2));
          
          if (effect.type === 'white_noise') {
            const noiseBuffer = await applyWhiteNoiseEffect(effect, totalDuration);
            debug(`Noise buffer length: ${noiseBuffer.length}`);
            effects.push({ ...effect, buffer: noiseBuffer });
          } else if (effect.type === 'pink_noise') {
            const noiseBuffer = await applyPinkNoiseEffect(effect, totalDuration);
            debug(`Noise buffer length: ${noiseBuffer.length}`);
            effects.push({ ...effect, buffer: noiseBuffer });
          } else if (effect.type === 'brown_noise') {
            const noiseBuffer = await applyBrownNoiseEffect(effect, totalDuration);
            debug(`Noise buffer length: ${noiseBuffer.length}`);
            effects.push({ ...effect, buffer: noiseBuffer });
          } else if (effect.type === 'slow_filter_sweep') {
            // Filter sweep is applied during mixing
            effects.push(effect);
          } else {
            warn(`Unknown effect type: ${effect.type}`);
          }
        }
      }
      
      // Mix audio
      info('Mixing audio...');
      const mixingConfig = config.mixing || {
        master_volume: 1.0,
        reverb: { enabled: false },
        stereo_width: 0.5
      };
      debug('Mixing config:', JSON.stringify(mixingConfig, null, 2));
      
      const stereo = mixAudio(trackBuffers, effects, mixingConfig, totalDuration);
      debug(`Mixed stereo length: ${stereo.left.length} samples`);
      let maxL = 0, maxR = 0;
      for (let i = 0; i < stereo.left.length; i++) {
        const absL = Math.abs(stereo.left[i]);
        const absR = Math.abs(stereo.right[i]);
        if (absL > maxL) maxL = absL;
        if (absR > maxR) maxR = absR;
      }
      debug(`Mixed peak amplitudes - L: ${maxL.toFixed(4)}, R: ${maxR.toFixed(4)}`);
      
      // Export to MP3
      const outputFile = options.output || `output-${timestamp}.mp3`;
      info(`Exporting to ${outputFile}...`);
      exportToMP3(stereo.left, stereo.right, outputFile);
      
      success(`Done! Output saved to ${outputFile}`);
      const fileSize = fs.statSync(outputFile).size;
      info(`File size: ${(fileSize / 1024 / 1024).toFixed(2)} MB`);
    } catch (err) {
      error('Error:', err.message);
      console.error(err.stack);
      process.exit(1);
    }
  });

program.parse();



# YAML Music Generator

Generate music from YAML files.

## Installation

```bash
bun install
```

## Usage

### Manual Mode (YAML-based)

```bash
bun run index.js input.yaml
```

Or specify a custom output file:

```bash
bun run index.js input.yaml -o my-output.mp3
```

### AI Generation Mode (Natural Language)

Generate music using natural language prompts powered by Ollama:

```bash
# Make sure Ollama is running
ollama serve

# Generate music from a prompt
bun run generate.js "background music"
bun run generate.js "calm piano music"
bun run generate.js "sleeping music for 3 hours"
bun run generate.js "energetic drums"

# Only generate YAML without audio
bun run generate.js "ambient pad" --yaml-only

# Specify output file
bun run generate.js "relaxing music" -o relaxing.mp3
```

**Setup for AI generation:**
1. Install Ollama: https://ollama.ai
2. Pull a model: `ollama pull qwen2.5-coder:32b`
3. Copy `.env.example` to `.env` and configure if needed
4. Run: `bun run generate.js "your prompt here"`

### Debug Mode

Enable verbose debug logging:

```bash
DEBUG=1 bun run index.js input.yaml
```

This will show:
- Full configuration loading
- Track buffer lengths and peak amplitudes
- Effect buffer information
- Mixing details
- File size information

### Example

Create an `input.yaml` file with your music configuration (see `input.yaml.example`), then run:

```bash
bun run index.js input.yaml
```

This will:
1. Load and parse `input.yaml`
2. **Rename** it to `input-<timestamp>.yaml` (preserves your work)
3. Generate all tracks and effects (with caching)
4. Mix everything together with effects and reverb
5. Export to `output-<timestamp>.mp3`

**Note:** The timestamp format is milliseconds since epoch (e.g., `1767896037083`)

## How It Works

1. Loads `input.yaml` and renames it to `input-timestamp.yaml`
2. Generates audio tracks based on the YAML configuration
3. Applies effects (noise, filters, etc.)
4. Mixes everything together with reverb and stereo effects
5. Exports to `output-timestamp.mp3`

## Caching

Audio snippets (oscillators, noise generators, instruments) are cached on disk in the `cache/` directory as 16-bit PCM files (`.pcm` extension). This significantly speeds up generation times when reusing the same sounds.

Cache files are:
- **Oscillators/Instruments**: Individual note durations (e.g., 10-120 seconds)
- **Noise effects**: 60-second reusable snippets that get looped
- **Format**: Raw 16-bit PCM (50% smaller than Float32Array)

The cache automatically handles deduplication - the same note with the same parameters will use the same cached file.

## Quick Examples

```bash
# Manual mode - create your own YAML
bun run index.js input.yaml.example

# AI mode - describe what you want
bun run generate.js "background music"
bun run generate.js "piano"
bun run generate.js "sleeping music"
```

## Supported Features

### Waveforms
- `sine` - Pure sine wave
- `triangle` - Triangle wave
- `square` - Square wave (reduce volume to avoid harshness)
- `sawtooth` - Sawtooth wave
- `supersaw` - Multiple detuned sawtooth waves (rich pad sound)

### Instruments
- `piano` - Piano-like sound with harmonics
- `felt_piano` - (alias for piano)

### Effects
- **White Noise** - With frequency filtering and fade in/out
- **Pink Noise** - With optional modulation
- **Slow Filter Sweep** - Low-pass filter that sweeps across the frequency spectrum

### Mixing
- **Reverb** - Configurable room size, damping, and wet level
- **Stereo Width** - Control the stereo spread
- **Master Volume** - Overall output level

## YAML Format

See `input.yaml.example` for a complete example with all features.

Key concepts:
- **Scales**: European notation (`c2major`, `a3minor`, etc.) where `h` = B
- **Tones**: 1-indexed scale degrees (use `-1` to skip)
- **Envelopes**: ADSR (Attack, Decay, Sustain, Release)
- **Loop**: Set to `0` for infinite looping within track duration
- **Timing**: Start beats and note durations in seconds


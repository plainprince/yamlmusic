# Sleeping Music YAML Format Documentation

This document explains the YAML format for defining atmospheric, minimal sleeping music.  

---

## **Top-level Fields**

| Field | Type | Description |
|-------|------|-------------|
| `music.name` | string | Name of the track/project |
| `music.info` | string | Short description or info about the track |
| `music.duration_seconds` | integer | Total duration of a single loop of the base composition |
| `music.bpm` | integer | Tempo in beats per minute |
| `music.loop` | integer | Times to repeat (1 = once, 3 = 3x). **Note: 0 is treated as 1 at music level** |

---

## **Tracks**

Tracks define the individual layers of sound.  

**Important rules:**  
- Each track must define **either** `waveform` **or** `instrument`.  
- Each track must define **either** `frequencies` **or** `tones + scale`.  

| Field | Type | Description |
|-------|------|-------------|
| `tracks[].name` | string | Name of the track |
| `tracks[].notes` | object | Defines the notes or tones for the track |
| `tracks[].notes.tones` | array of integers | Relative tones in the scale (use `-1` to skip a tone/frequency) |
| `tracks[].notes.scale` | string | Scale in the format `notenoteheightminormajor` (European notation: `a` = `h`) |
| `tracks[].frequencies` | array of floats | Optional: direct frequency values in Hz instead of scale/tones |
| `tracks[].waveform` | string | Synth waveform (e.g., `sine`, `triangle`, `supersaw`) |
| `tracks[].instrument` | string | Optional: named instrument (e.g., `piano`, `felt_piano`) |
| `tracks[].volume` | float | Volume of the track (0.0–1.0) |
| `tracks[].envelope` | object | ADSR envelope |
| `tracks[].envelope.attack_seconds` | float | Attack time |
| `tracks[].envelope.decay_seconds` | float | Decay time |
| `tracks[].envelope.sustain_seconds` | float | Sustain duration |
| `tracks[].envelope.release_seconds` | float | Release time |
| `tracks[].timing` | object | Timing information for note playback |
| `tracks[].timing.note_duration_seconds` | float | How long each note lasts |
| `tracks[].timing.start_beats` | integer | When the track starts (in beats) |
| `tracks[].timing.loop` | integer | Loop count (**0 = infinite** until duration, 1+ = specific repeats) |

---

## **Effects**

Effects are additional sound layers applied globally or per track.  

### Noise Effects
- `type: white_noise`  
  - `volume`: float  
  - `min_frequency_hz`: float  
  - `max_frequency_hz`: float  
  - `fade_in_seconds` (optional)  
  - `fade_out_seconds` (optional)  

- `type: pink_noise`  
  - `volume`: float  
  - `min_frequency_hz`: float  
  - `max_frequency_hz`: float  
  - `modulation` (optional):  
    - `rate_hz`: float  
    - `depth`: float  

### Sweep / Filter Effects
- `type: slow_filter_sweep`  
  - `volume`: float (0.0-1.0, wet/dry mix. 0=disabled, 1.0=full filter)
  - `target`: string (`master` or track)  
  - `min_cutoff_hz`: float  
  - `max_cutoff_hz`: float  
  - `sweep_duration_seconds`: float  
  - `loop`: boolean

**Note on tones**: Scales (major/minor) contain 7 notes per octave. Tones wrap to higher octaves:
- **1-7**: First octave (1=root, 7=seventh)
- **8-14**: Second octave (8=root+octave, 14=seventh+octave)  
- **15-21**: Third octave, and so on...
- **Negative**: Skip this note position (e.g., `-1`, `-2`, etc.)  

---

## **Mixing**

| Field | Type | Description |
|-------|------|-------------|
| `mixing.master_volume` | float | Overall volume (0.0–1.0) |
| `mixing.reverb.enabled` | boolean | Enable reverb |
| `mixing.reverb.room_size` | float | Room size for reverb |
| `mixing.reverb.damping` | float | Damping factor |
| `mixing.reverb.wet_level` | float | Wet signal level |
| `mixing.stereo_width` | float | Stereo width (0–1) |

---

## **Example YAML**

```yaml
music:
  name: "Nocturnal Drift v6"
  info: "Minimal atmospheric sleeping music. Long evolving tones and textures."
  duration_seconds: 3600
  bpm: 60
  loop: 3   # total playtime = 3 hours

tracks:
  - name: "low_drone"
    notes:
      tones: [1]
      scale: "c2major"
    waveform: "sine"
    volume: 0.25
    envelope:
      attack_seconds: 15
      sustain_seconds: 9999
      release_seconds: 15
    timing:
      note_duration_seconds: 120
      start_beats: 0
      loop: 0   # infinite per track

  - name: "warm_pad"
    notes:
      tones: [1, 5]
      scale: "c3major"
    waveform: "supersaw"
    volume: 0.18
    envelope:
      attack_seconds: 10
      sustain_seconds: 9999
      release_seconds: 12
    timing:
      note_duration_seconds: 60
      start_beats: 4
      loop: 0

  - name: "upper_pad"
    notes:
      tones: [1, 3, 5]
      scale: "g3major"
    waveform: "triangle"
    volume: 0.12
    envelope:
      attack_seconds: 8
      sustain_seconds: 9999
      release_seconds: 10
    timing:
      note_duration_seconds: 90
      start_beats: 8
      loop: 0

  - name: "soft_piano_echo"
    notes:
      tones: [1, 3, -1, 5]
      scale: "a3minor"
    instrument: "piano"
    volume: 0.10
    envelope:
      attack_seconds: 1.5
      decay_seconds: 6
      sustain_seconds: 3
      release_seconds: 8
    timing:
      note_duration_seconds: 12
      start_beats: 0
      loop: 0

effects:
  - type: "white_noise"
    volume: 0.05
    params:
      min_frequency_hz: 200
      max_frequency_hz: 4000
      fade_in_seconds: 20
      fade_out_seconds: 20

  - type: "pink_noise"
    volume: 0.03
    params:
      min_frequency_hz: 80
      max_frequency_hz: 1200
      modulation:
        rate_hz: 0.05
        depth: 0.2

  - type: "slow_filter_sweep"
    volume: 0.0
    params:
      target: "master"
      min_cutoff_hz: 300
      max_cutoff_hz: 2500
      sweep_duration_seconds: 180
      loop: true

mixing:
  master_volume: 0.7
  reverb:
    enabled: true
    room_size: 0.85
    damping: 0.6
    wet_level: 0.4
  stereo_width: 0.7
`‌```
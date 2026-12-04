> [!NOTE]
> **Disclaimer:** This project is entirely AI-generated.

<h1 align="center"><a href="https://usyless.uk/graph"><img src="https://github.com/usyless/UsyGraph/blob/main/favicon.svg?raw=true" alt="logo" width="160" height="160"></a><br>UsyGraph</h1><h3 align="center">Online Frequency Response Grapher</h3>

- https://usyless.uk/graph
- All processing is done on device and no analytics are performed.
- #### Feel free to contribute or suggest changes
- #### Found a bug? Report it to @usy_ on Discord!

# General use
- Press "Load Frequency Responses" to upload one or more CSV/TXT frequency response files (`freq, dB`), or drop files directly onto the page
- Press "Load Target (CSV/TXT)" to upload target curves (`freq, dB`), displayed as grey dashed lines
- Press "Load Preference Bounds" to upload preference bound targets (`freq, db, upper_db, lower_db`), displayed as a shaded grey region with distinct upper and lower borders
- Uploading matching Left and Right channel files (e.g. `HD600 L.csv` and `HD600 R.csv`, `_L`/`_R`, `-L`/`-R`, `(L)`/`(R)`, or `L`/`R`) automatically averages them into a single `L+R` curve; click **Split L/R** to separate them back into two curves, or **Group L/R** to re-combine them
- Scroll over the graph to zoom the Y-axis scale, drag vertically to pan, and press `H` to toggle the bottom curve tray
- Press **Export SVG** or **Export PNG** in the bottom bar to save the current graph

# Graph Settings
### Y-Axis Scale
- Adjust the total vertical span in dB using the input or presets (`30`, `50`, `60`, `80` dB), set a custom center dB, or press **Auto Center Y** to frame visible curves
### Normalisation
- Choose how lines are aligned together on the graph:
  - **At Freq**: aligns all curves at a specific frequency (default `1000 Hz`)
  - **Average**: aligns all curves by their log-frequency-weighted average dB across a configurable frequency range (default `300 – 3000 Hz`)
  - **None**: displays raw dB positions with only individual per-curve offsets applied
- Set **Reference Level (dB)** to pick where normalised curves align
### Smoothing & Tilt
- **Smoothing**: fractional-octave log-frequency smoothing (`None`, `1/48`, `1/24`, `1/12`, `1/6`, `1/3`, `1/2`, `1` oct), with an option to also smooth targets
- **Global Tilt (dB/oct)**: applies a linear tilt across all curves (e.g. `-1` for `-1 dB/oct`), pivoted at **Tilt Pivot (Hz)** (default `1000 Hz`)
### Compensation
- Use **Compensate All FRs** to quickly compensate every frequency response against a single target or curve, or set individual compensation targets per row in the bottom tray

# Per-Curve Controls (Bottom Tray)
- **Visibility (Eye icon)**: toggle any frequency response, target, or preference bound on or off
- **Colour Swatch**: pick any custom colour for any line or preference bound
- **dB**: apply an individual vertical dB offset
- **Tilt**: apply an individual `dB/oct` tilt (when a target is tilted, compensating a curve to that target includes the target's tilt)
- **Comp**: compensate any frequency response, preference bound, or target against any loaded target, preference bound, or other frequency response

# PEQ Tools
- Click **PEQ Tools** in the sidebar or **EQ** on any curve row to open the live Parametric EQ panel
- Add, toggle, and edit `PK` (Peaking), `LSQ` (Low Shelf), and `HSQ` (High Shelf) biquad filter bands with automatic negative preamp calculation
- Click **Create PEQ Curve** to apply the PEQ to any curve (FR, target, or preference bound) and add the result as a new entry (`PEQ` badge) that remembers its filters
- Click **Edit EQ** on any PEQ'd entry to reopen its remembered filters and adjust them live on the graph
- **Import APO**: paste existing Equalizer APO filter lines directly into the editor
- **Export EQ**: download or copy in **Equalizer APO** (`.txt`) format or **Wavelet** 127-band fine-grained `GraphicEQ` (`.txt`) format

# Running Locally
UsyGraph is a pure static website with no build step required.

1. Run a local static server: `npm run serve` (defaults to `http://localhost:8182`, override with `PORT=8183 npm run serve`)
2. Run unit tests: `npm test`

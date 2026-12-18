# Sagittarius A* HD

Extract the entire ZIP, then open **index.html** in a modern browser. Keep all files together. No server, package installation or internet connection is required.

## Explore

- Drag the image to orbit the black hole. Click or tap to cycle through three viewing angles.
- Use **+** and **−** to zoom, or pinch on a touchscreen.
- Choose **120×** to see the gas move more clearly. At **1×**, one real second advances the simulation by one second.
- Pause to inspect the rings. If your device requests reduced motion, press Play to start.
- For keyboard control, use Tab to focus the image, then use the arrow keys and + or −. Hold Shift for larger angle changes.

## Source

| File | Contents |
| --- | --- |
| index.html | Page markup, canvas, controls and embedded icons |
| styles.css | Responsive layout, colours and focus styles |
| simulation.js | Ray tracing, procedural textures, animation and input handling |
| LICENSE-icons.txt | Licence notices for the embedded Lucide icons |

The simulation uses a simplified non-rotating black hole model. The gas, glow, colours and star field are illustrative. The timer measures simulated elapsed time. There is no live telescope feed.

To customise the view, edit the initial tilt, az and zoom values in simulation.js. The makeDisc and makeSky functions generate the textures. The project function calculates the light paths for each view, and evolve animates the gas. Save your changes and reload the page.
# blackhole

## Hand controls

Serve this folder with `python3 -m http.server 8001 --bind 127.0.0.1` and open http://localhost:8001, or use an HTTPS deployment. Direct file viewing still supports the manual controls. On a phone use HTTPS.

Choose **Hand controls** (the hand icon), optionally enable microphone detection, and start the camera. Keep one hand in view with the palm facing the lens.

- Move an open hand to orbit. Close it to reposition without moving the view.
- Pinch thumb and index finger together and move the hand vertically to zoom.
- Touch thumb and middle finger, then separate them quickly to cycle 1× → 30× → 120× → 600× → 1×. With the optional mic, a short sharp snap while your hand is visible also works. Other sharp noises can trigger it.
- Stop or press Escape to release devices. Leaving the active tab also stops tracking.

Video and audio are processed locally. The bundled Google MediaPipe Tasks Vision 0.10.22-rc.20250304 runtime and Hand Landmarker float16 v1 model are in vendor/vision. See vendor/vision/LICENSE.txt.

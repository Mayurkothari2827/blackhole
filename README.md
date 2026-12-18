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

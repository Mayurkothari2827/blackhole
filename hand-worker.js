// Classic worker so MediaPipe can load its WebAssembly glue via importScripts.
let detector;
self.onmessage = async ({data}) => {
  const {bitmap, now} = data;
  try {
    if (!bitmap) {
      const {FilesetResolver, HandLandmarker} = await import('./vendor/vision/vision_bundle.mjs');
      const files = await FilesetResolver.forVisionTasks('./vendor/vision/wasm');
      detector = await HandLandmarker.createFromOptions(files, data.options);
      postMessage({ready:true});
    } else {
      postMessage({points:detector.detectForVideo(bitmap,now).landmarks[0], now});
    }
  } catch (error) {
    postMessage({error:String(error)});
  } finally {
    bitmap?.close();
  }
};

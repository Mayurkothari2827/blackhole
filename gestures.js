// All measurements use palm widths so gestures work at different distances.
function handMotion(actions) {
  let previous, pinching = false, armed = 0, lastSnap = -Infinity;
  let seen = -Infinity;
  function snap(now) {
    if (now - lastSnap < 900 || now - seen > 350) return;
    lastSnap = now;
    armed = 0;
    actions.snap();
  }
  function update(points, now, aspect) {
    if (!points || now - seen > 350) {
      previous = null;
      pinching = false;
      armed = 0;
      if (!points) return 'Show your hand';
    }
    seen = now;
    const distance = (a,b) => Math.hypot((points[a].x - points[b].x) * aspect, points[a].y - points[b].y);
    const size = Math.max(.025, distance(5,17));
    const index = distance(4,8) / size;
    const middle = distance(4,12) / size;
    if (middle < .34 && middle < index) armed = now;
    if (armed && now - armed > 420) armed = 0;
    if (armed && middle > .69) snap(now);
    pinching = index < (pinching ? .53 : .32) && !armed;
    const open = [8,12,16,20].every(i => distance(i,0) > distance(i-2,0) + .12 * size);
    const mode = armed || now - lastSnap < 550 ? 'Snap' : pinching ? 'Zoom' : open ? 'Orbit' : 'Ready';
    // Average the knuckles. Keep a small noise margin without discarding
    // the remainder of slow, deliberate movements.
    const x = (points[5].x + points[9].x + points[13].x) / 3;
    const y = (points[5].y + points[9].y + points[13].y) / 3;
    if (previous?.mode !== mode) previous = {mode,x,y};
    const dx = x - previous.x, dy = y - previous.y;
    const length = mode === 'Zoom' ? Math.abs(dy) : Math.hypot(dx,dy);
    if (length > .18) previous = {mode,x,y};
    else if (length > .005) {
      const gain = 1 - .005 / length;
      if (mode === 'Orbit') actions.orbit(dx * gain,dy * gain);
      if (mode === 'Zoom') actions.zoomBy(dy * gain);
      previous.x += dx * gain;
      previous.y += dy * gain;
    }
    return mode === 'Snap' && !armed ? document.querySelector('.sa-rate span').textContent : mode;
  }
  return {update,snap};
}

// Look for a brief high-frequency attack above the recent noise floor.
function listen(context, stream, snap) {
  const high = context.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = 2200;
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  context.createMediaStreamSource(stream).connect(high).connect(analyser);
  const buffer = new Float32Array(analyser.fftSize);
  let floor = .012, onset = 0;
  return now => {
    analyser.getFloatTimeDomainData(buffer);
    let peak = 0;
    for (const sample of buffer) peak = Math.max(peak, Math.abs(sample));
    if (peak > Math.max(.045, floor * 5)) onset ||= now;
    if (onset && peak < .025) {
      if (now - onset < 180) snap(now);
      onset = 0;
    }
    floor += (peak - floor) * .09;
  };
}

function setupHands(actions) {
  const panel = document.querySelector('#hands');
  const toggle = document.querySelector('.sa-hand');
  const start = panel.querySelector('button');
  const mic = panel.querySelector('input');
  const active = document.querySelector('.sa-tracking');
  const video = active.querySelector('video');
  const status = active.querySelector('span');
  const error = panel.querySelector('output');
  let session;
  function show(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }
  function stop() {
    const old = session;
    session = null;
    if (old) {
      cancelAnimationFrame(old.frame);
      old.stream?.getTracks().forEach(track => track.stop());
      old.audio?.close();
      old.worker?.terminate();
      old.model?.close();
      actions.tracking(false);
    }
    video.srcObject = null;
    active.hidden = true;
    toggle.hidden = false;
    start.disabled = mic.disabled = false;
    start.textContent = 'Start camera';
    show(false);
  }
  toggle.onclick = () => session ? stop() : show(panel.hidden);
  active.querySelector('button').onclick = stop;
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session?.running) stop();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') stop();
  });

  start.onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia || location.protocol === 'file:') {
      error.textContent = 'Open the site over HTTPS or localhost for camera controls.';
      return;
    }
    const current = session = {};
    error.textContent = '';
    start.disabled = mic.disabled = true;
    start.textContent = 'Starting…';
    let message = 'Check camera permissions and availability. For camera only, uncheck microphone.';
    try {
      if (mic.checked) {
        current.audio = new AudioContext();
        await current.audio.resume();
        if (session !== current) return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode:'user',width:640,height:480}, audio:mic.checked
      });
      if (session !== current) return stream.getTracks().forEach(track => track.stop());
      current.stream = video.srcObject = stream;
      for (const track of stream.getTracks()) track.onended = () => {
        if (session === current) stop();
      };
      await video.play();
      if (session !== current) return;
      message = 'Hand tracking could not start. Check the local model files and browser support.';
      const options = {
        baseOptions: {modelAssetPath:new URL('./vendor/vision/hand_landmarker.task',location.href).href},
        runningMode:'VIDEO', numHands:1
      };
      if (window.Worker && window.createImageBitmap && window.OffscreenCanvas) {
        try {
          const worker = current.worker = new Worker('./hand-worker.js');
          await new Promise((resolve,reject) => {
            worker.onmessage = ({data}) => data.ready ? resolve() : reject(data.error);
            worker.onerror = reject;
            worker.postMessage({options});
          });
        } catch (error) {
          current.worker?.terminate();
          current.worker = null;
          console.warn('Using foreground tracking',error);
        }
      }
      if (session !== current) return;
      if (!current.worker) {
        const {FilesetResolver, HandLandmarker} = await import('./vendor/vision/vision_bundle.mjs');
        const files = await FilesetResolver.forVisionTasks('./vendor/vision/wasm');
        const model = await HandLandmarker.createFromOptions(files,options);
        if (session !== current) return model.close();
        current.model = model;
      }
      current.running = true;
      actions.tracking(true);
      if (document.hidden) return stop();
      const motion = handMotion(actions);
      const sample = current.audio && listen(current.audio,stream,motion.snap);
      show(false);
      toggle.hidden = true;
      active.hidden = false;
      status.textContent = 'Show your hand';
      let last = -Infinity, time = -1, busy = false;
      function fail(e) {
        if (session !== current) return;
        stop();
        show(true);
        error.textContent = 'Tracking interrupted. Restart the camera.';
        console.error(e);
      }
      function receive({points,now,error}) {
        if (session !== current) return;
        if (error) return fail(error);
        busy = false;
        const label = motion.update(points,now,video.videoWidth/video.videoHeight);
        if (status.textContent !== label) status.textContent = label;
      }
      const worker = current.worker;
      if (worker) {
        worker.onmessage = e => receive(e.data);
        worker.onerror = fail;
      }
      function tick(now) {
        if (session !== current) return;
        try {
          sample?.(now);
          // Never queue stale video frames behind an unfinished detection.
          if (!busy && now - last >= (worker ? 30 : 65) && video.readyState >= 2 && video.currentTime !== time) {
            time = video.currentTime;
            last = now;
            if (worker) {
              busy = true;
              createImageBitmap(video).then(bitmap => {
                if (session !== current) return bitmap.close();
                worker.postMessage({bitmap,now},[bitmap]);
              }).catch(fail);
            } else {
              receive({points:current.model.detectForVideo(video,now).landmarks[0],now});
            }
          }
          current.frame = requestAnimationFrame(tick);
        } catch (e) {
          fail(e);
        }
      }
      current.frame = requestAnimationFrame(tick);
    } catch (e) {
      if (session !== current) return;
      stop();
      show(true);
      error.textContent = message;
      console.error(e);
    }
  };
}

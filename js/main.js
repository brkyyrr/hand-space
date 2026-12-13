import { HandTracker, INDEX_TIP, WRIST } from './hands.js';
import { ZoneEngine, layoutZones } from './zones.js';
import { Motion, ViewGuess } from './motion.js';
import { Painter } from './draw.js';
import { HandSynth, STYLES } from './audio.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FOCAL = 0.9; // odak / görüntünün uzun kenarı; tipik telefon ve web kamerası
const FORMATS = { wide: [1920, 1080], square: [1080, 1080] };

const $ = (id) => document.getElementById(id);
const canvas = $('view'), ctx = canvas.getContext('2d', { alpha: false });
const video = $('source');
const tracker = new HandTracker(), engine = new ZoneEngine(), painter = new Painter(ctx), synth = new HandSynth();

const saved = (() => { try { return JSON.parse(localStorage.handSpace) ?? {}; } catch { return {}; } })();
const opts = { mirror: true, sound: true, style: 'bell', dim: true, format: 'wide', camera: '', ...saved };
if (!FORMATS[opts.format]) opts.format = 'wide';
if (!STYLES[opts.style]) opts.style = 'bell';
synth.setStyle(opts.style);
let sampleMode = false; // örnek videonun ayarları kalıcı olmasın
const save = () => { if (sampleMode) return; try { localStorage.handSpace = JSON.stringify(opts); } catch { /* gizli pencere */ } };

let motion = new Motion(), viewGuess = new ViewGuess();
let landmarker = null, stream = null, zones = null, depthSamples = [], running = false, lastTs = 0;
let frames = 0, detectMs = 0, fpsSince = performance.now();
const lastTip = {};

const status = (text, isError = false) => {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
};

const modelReady = (async () => {
  const { FilesetResolver, HandLandmarker } = await import(`${MP}/vision_bundle.mjs`);
  const fileset = await FilesetResolver.forVisionTasks(`${MP}/wasm`);
  const create = (delegate) => HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  try { landmarker = await create('GPU'); } catch (e) {
    console.warn('GPU kullanılamadı, işlemciye geçildi', e);
    landmarker = await create('CPU');
  }
  // İlk algılama GPU programlarını derler ve saniyeler sürer; kamera açılmadan bitsin.
  landmarker.detectForVideo(canvas, (lastTs = performance.now()));
})();
modelReady.then(() => status('Hazır.'), (e) => {
  console.error(e);
  status('El takibi modeli indirilemedi. İnternet bağlantını denetleyip sayfayı yenile.', true);
});

// --- Görüntü kaynağı ---

const CAMERA_ERRORS = {
  NotAllowedError: 'Kamera izni verilmedi. Adres çubuğundaki kamera simgesinden izin ver, sonra yeniden dene.',
  NotFoundError: 'Kamera bulunamadı. DroidCam istemcisinin açık ve telefona bağlı olduğunu denetle.',
  NotReadableError: 'Kamera başka bir program tarafından kullanılıyor. O programı kapatıp yeniden dene.',
  OverconstrainedError: 'Seçili kamera artık yok. Yeniden dene.',
  CameraTimeout: 'Kamera yanıt vermedi. Onu kullanan öteki sekme ve programları kapat, USB kablosunu çıkarıp tak, sonra yeniden dene.',
  FlatPicture: 'Kamera yalnızca düz renk gönderiyor. Merceğin açık olduğunu denetle, USB kablosunu çıkarıp tak ve kamerada Webcam kipini yeniden seç. Sürerse sayfayı Chrome ile aç.',
};

const SIZES = [[1920, 1080], [1280, 720]];
const failure = (name) => Object.assign(new Error(name), { name });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function closeCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
}

// Tarayıcı, meşgul kamerada yanıt vermeden bekleyebilir; kullanıcı donmuş ekranda kalmasın.
function within(ms, promise, onLate) {
  let late = false;
  promise.then((v) => late && onLate?.(v), () => {});
  return Promise.race([promise, pause(ms).then(() => { late = true; throw failure('CameraTimeout'); })]);
}

const getCamera = ([width, height], deviceId) => within(20_000, navigator.mediaDevices.getUserMedia({
  audio: false,
  video: {
    width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 30 },
    ...(deviceId && { deviceId: { exact: deviceId } }),
  },
}), (lateStream) => lateStream.getTracks().forEach((t) => t.stop()));

// Bazı USB kameralar bir biçimde yalnız düz renk gönderir. İlk kareler de boş olabilir, biraz bekle.
async function hasPicture() {
  const probe = new OffscreenCanvas(32, 18).getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < 12; i++) {
    probe.drawImage(video, 0, 0, 32, 18);
    const { data } = probe.getImageData(0, 0, 32, 18), min = [255, 255, 255], max = [0, 0, 0];
    data.forEach((v, j) => { const c = j % 4; if (c < 3) { min[c] = Math.min(min[c], v); max[c] = Math.max(max[c], v); } });
    if (max.some((v, c) => v - min[c] > 8)) return true;
    await pause(250);
  }
  return false;
}

async function openCamera() {
  let picture = false;
  for (const size of SIZES) {
    closeCamera();
    try {
      stream = await getCamera(size, opts.camera);
    } catch (e) {
      if (!opts.camera || !['OverconstrainedError', 'NotFoundError'].includes(e.name)) throw e;
      opts.camera = ''; stream = await getCamera(size, ''); // kayıtlı kamera çıkarılmış
    }
    opts.camera = stream.getVideoTracks()[0].getSettings().deviceId ?? '';
    video.removeAttribute('src');
    video.srcObject = stream;
    await within(8_000, video.play());
    picture = await hasPicture();
    if (picture) break;
    console.warn('Tek renk görüntü', size, stream.getVideoTracks()[0].label);
  }
  save();
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  $('camera').replaceChildren(...cams.map((c, i) => new Option(c.label || `Kamera ${i + 1}`, c.deviceId)));
  $('camera').value = opts.camera;
  $('camera').hidden = cams.length < 2;
  if (!picture) throw failure('FlatPicture');
  const current = stream;
  current.getVideoTracks()[0].addEventListener('ended', () => {
    if (stream === current) stop('Kamera bağlantısı koptu. Kabloyu denetleyip yeniden aç.');
  });
}

async function openSample() {
  closeCamera();
  const file = await fetch('ornek.mp4'); // belleğe alınır; yerel sunucu ileri sarmayı desteklemez
  if (!file.ok) throw new Error('ornek.mp4 bulunamadı');
  video.src = URL.createObjectURL(await file.blob()); video.loop = true; video.muted = true;
  sampleMode = true;
  Object.assign(opts, { mirror: false, format: 'square', dim: false });
  await video.play();
}

async function begin(open) {
  const buttons = [$('start'), $('sample'), $('camera')];
  buttons.forEach((b) => (b.disabled = true));
  if (opts.sound) synth.start().catch((e) => console.warn('Ses açılamadı', e));
  stop('Görüntü açılıyor…', false); // geçiş sırasında donmuş kare yerine durum yazısı görünsün
  try {
    await open();
    if (!landmarker) { status('El takibi modeli yükleniyor…'); await modelReady; }
    resetTracking(); applyOptions();
    document.body.classList.add('live');
    running = true; nextFrame();
  } catch (e) {
    console.error(e);
    closeCamera();
    status(CAMERA_ERRORS[e.name] ?? `Başlatılamadı: ${e.message}`, true);
  } finally { buttons.forEach((b) => (b.disabled = false)); }
}

function stop(message, isError = true) {
  running = false;
  if (recorder) toggleRecord();
  for (const side of ['left', 'right']) synth.hold(side, false);
  synth.motion(0, 0, false);
  document.body.classList.remove('live');
  status(message, isError);
}

// --- Kare döngüsü ---
// Algılama ile çizim aynı kareyi kullanır; böylece iskelet elin gerisinde kalmaz.

function nextFrame() {
  if (!running) return;
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(tick);
  else requestAnimationFrame(tick);
}

function tick() {
  if (!running) return;
  try { renderFrame(); } catch (e) { console.error(e); }
  nextFrame();
}

function renderFrame() {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw) return;
  const now = performance.now(), { width, height } = canvas;
  const scale = Math.max(width / vw, height / vh);
  const view = { width, height, focal: FOCAL * Math.max(vw, vh) * scale };

  ctx.save();
  if (opts.mirror) { ctx.translate(width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(video, (width - vw * scale) / 2, (height - vh * scale) / 2, vw * scale, vh * scale);
  ctx.restore();

  const ts = Math.max(now, lastTs + 1); lastTs = ts; // model artan zaman ister
  const result = landmarker.detectForVideo(canvas, ts);
  const hands = tracker.update(result, view, opts.mirror, now);
  detectMs += performance.now() - now;

  if (opts.dim) { // ince çizgiler açık renkli odada da okunsun
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#b3aa9a'; ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
  }

  painter.begin(view, opts.mirror ? 10 : 22);
  placeZones(hands, view);
  moveMusic(hands, view, now);
  if (zones) interact(hands, view, now);
  for (const side of ['left', 'right']) if (hands[side]) painter.hand(side, hands[side]);
  updateHud(hands, now);
}

// Müziği elin hareketine bağlar; kamera açısı yanlış seçiliyse bir kez kendisi düzeltir.
function moveMusic(hands, view, now) {
  const at = (h) => h && [0, 1].map((i) => (h.positions[INDEX_TIP][i] / h.positions[INDEX_TIP][2]) * view.focal / view.height);
  const points = { left: at(hands.left), right: at(hands.right) };
  const energy = motion.update(points, now);
  const lead = motion.speed.left > motion.speed.right ? points.left : points.right;
  const height = lead ? Math.min(1, Math.max(0, 0.5 - lead[1])) : 0;
  synth.motion(energy, height, Boolean(lead ?? points.left ?? points.right));
  if (viewGuess?.isWrong(hands) && !recorder) { viewGuess = null; actions.mirror(); applyOptions(); }
}

// Küreler ilk görülen elin derinliğine oturur; R tuşu yeniden hizalar.
function placeZones(hands, view) {
  if (zones) return;
  for (const h of [hands.left, hands.right]) if (h?.fresh) depthSamples.push(h.depth);
  if (depthSamples.length < 20) return;
  zones = layoutZones(view, depthSamples.sort((a, b) => a - b)[depthSamples.length >> 1]);
  engine.reset();
}

function interact(hands, view, now) {
  for (const side of ['left', 'right']) {
    const hand = hands[side], tip = hand?.positions[INDEX_TIP] ?? null;
    const prev = lastTip[side];
    const speed = tip && prev ? Math.hypot(...tip.map((v, i) => v - prev.p[i])) / Math.max(0.01, (now - prev.t) / 1000) : 0;
    lastTip[side] = tip && { p: tip, t: now };
    for (const ev of engine.update(side, tip, zones, now)) {
      if (ev.type !== 'enter') continue;
      painter.ripple(zones.find((z) => z.id === ev.zone), now);
      synth.strike(ev.zone, speed);
    }
    if (hand?.pinching) {
      const [x, y, z] = hand.positions[WRIST];
      const clamp = (v) => Math.min(1, Math.max(0, v));
      synth.hold(side, true, clamp(0.75 - (y / z) * view.focal / view.height), clamp(0.5 + (x / z) * view.focal / view.width));
    } else synth.hold(side, false);
  }
  for (const z of zones) painter.zone(z, engine.isActive(z.id));
  painter.drawRipples(now);
}

function updateHud(hands, now) {
  frames++;
  if (now - fpsSince < 500) return;
  const n = [hands.left, hands.right].filter(Boolean).length;
  const fps = Math.round((frames * 1000) / (now - fpsSince));
  $('hud').textContent = `${n ? `${n} el izleniyor` : 'Elini kameraya göster'}\n${fps} kare/sn · algılama ${(detectMs / frames).toFixed(0)} ms`;
  frames = 0; detectMs = 0; fpsSince = now;
}

// --- Kayıt ---

let recorder = null;
function toggleRecord() {
  if (recorder) { recorder.stop(); recorder = null; $('record').setAttribute('aria-pressed', 'false'); return; }
  const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  const out = canvas.captureStream();
  synth.recordTap?.stream.getAudioTracks().forEach((t) => out.addTrack(t));
  const rec = new MediaRecorder(out, { mimeType: type, videoBitsPerSecond: 14_000_000 }), parts = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  rec.onstop = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(parts, { type }));
    a.download = `hand-space-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  rec.start(1000);
  recorder = rec;
  $('record').setAttribute('aria-pressed', 'true');
}

// --- Ayarlar ---

function resetTracking() { motion = new Motion(); tracker.reset(); engine.reset(); zones = null; depthSamples = []; }

function applyOptions() {
  const [w, h] = FORMATS[opts.format];
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  $('mirror').textContent = opts.mirror ? 'Açı: karşıdan' : 'Açı: göz hizası';
  $('format').textContent = opts.format === 'wide' ? 'Biçim: geniş' : 'Biçim: kare';
  $('sound').textContent = opts.sound ? 'Ses: açık' : 'Ses: kapalı';
  $('style').textContent = `Tarz: ${STYLES[opts.style]}`;
  $('dim').textContent = opts.dim ? 'Karartma: açık' : 'Karartma: kapalı';
  synth.setMuted(!opts.sound);
  save();
}

const actions = {
  mirror() { viewGuess = null; opts.mirror = !opts.mirror; resetTracking(); }, // elle seçim otomatiği kapatır
  // Kayıt sürerken tuval boyu değişirse dosya bozulur.
  format() { if (recorder) return; opts.format = opts.format === 'wide' ? 'square' : 'wide'; resetTracking(); },
  sound() { opts.sound = !opts.sound; if (opts.sound) synth.start(); },
  style() {
    const names = Object.keys(STYLES);
    opts.style = names[(names.indexOf(opts.style) + 1) % names.length];
    synth.setStyle(opts.style);
  },
  dim() { opts.dim = !opts.dim; },
  zones: resetTracking,
  record: toggleRecord,
  home() { location.reload(); },
};
for (const [id, run] of Object.entries(actions)) $(id).addEventListener('click', () => { run(); applyOptions(); });

const KEYS = { a: 'mirror', b: 'format', s: 'sound', t: 'style', k: 'dim', r: 'zones', v: 'record' };
addEventListener('keydown', (e) => {
  if (!running || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.tagName === 'SELECT') return;
  const id = KEYS[e.key.toLowerCase()];
  if (id) { actions[id](); applyOptions(); }
});

addEventListener('pagehide', closeCamera);
// Örnek video repoda yoktur; klasöre ornek.mp4 konursa düğme görünür.
fetch('ornek.mp4', { method: 'HEAD' }).then((r) => { $('sample').hidden = !r.ok; }, () => {});
$('start').addEventListener('click', () => begin(openCamera));
$('sample').addEventListener('click', () => begin(openSample));
$('camera').addEventListener('change', () => { opts.camera = $('camera').value; begin(openCamera); });

// Fare durunca düğmeler gizlenir; ekran kaydı temiz kalır.
let idle;
const wake = () => {
  document.body.classList.remove('idle');
  clearTimeout(idle);
  idle = setTimeout(() => document.body.classList.add('idle'), 3000);
};
for (const ev of ['pointermove', 'keydown', 'focusin']) addEventListener(ev, wake);
applyOptions();

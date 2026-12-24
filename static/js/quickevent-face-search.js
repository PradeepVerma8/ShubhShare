(function () {
  const panel = document.getElementById("qePhotoSearch");
  if (!panel) return;

  const form = document.getElementById("qePhotoSearchForm");
  const input = document.getElementById("qeSelfieFile");
  const start = document.getElementById("qeFindPhotos");
  const stop = document.getElementById("qeStopPhotoSearch");
  const status = document.getElementById("qePhotoSearchStatus");
  const selfieReady = document.getElementById("qeSelfieReady");
  const progress = document.getElementById("qePhotoSearchProgress");
  const bar = document.getElementById("qePhotoSearchBar");
  const count = document.getElementById("qePhotoSearchCount");
  const timing = document.getElementById("qePhotoSearchTime");
  const results = document.getElementById("qePhotoMatches");
  const pageSize = 200;
  const matchDistance = 0.55;
  const packageMirrors = [
    "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/",
    "https://unpkg.com/@vladmandic/face-api@1.7.15/",
  ];
  const pinnedAssets = {
    runtime: { path: "dist/face-api.js", size: 1333943, sha256: "0160f7af3a8c78cece45c7ecc765383bad74becfd438bb787cdd627b2d6f2cf6" },
    recognition: { path: "model/face_recognition_model.bin", size: 6444032, sha256: "b413e420d6840b2775fba32008db6f3cddb07d485967fb42cfcf379c16a8c589" },
  };
  let models;
  let currentSearch;

  async function withRetry(operation, retries = 3) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await operation(attempt);
      } catch (error) {
        if (attempt === retries) throw error;
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
      }
    }
  }

  async function readAsset(url, read, attempt = 0, timeoutMs = 12000) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const address = new URL(url, window.location.href);
      const response = await fetch(address, {
        signal: controller.signal,
        cache: attempt ? "reload" : "default",
        headers: address.origin === window.location.origin ? { "ngrok-skip-browser-warning": "1" } : {},
      });
      if (response.status !== 200) throw new Error(`Asset returned HTTP ${response.status}`);
      return await read(response);
    } finally {
      clearTimeout(timeout);
    }
  }

  async function joinAssetParts(base, parts, report) {
    let total = 0;
    let received = 0;
    let next = 0;
    let failed = false;
    const offsets = parts.map(({ size }) => {
      const offset = total;
      total += size;
      return offset;
    });
    const combined = new Uint8Array(total);
    report(0, total);

    async function downloadParts() {
      try {
        while (!failed && next < parts.length) {
          const index = next++;
          const { path, size } = parts[index];
          const chunk = await withRetry((attempt) => readAsset(new URL(path, base), async (response) => {
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (bytes.byteLength !== size) throw new Error("Incomplete AI file");
            return bytes;
          }, attempt), 1);
          combined.set(chunk, offsets[index]);
          received += chunk.byteLength;
          report(received, total);
        }
      } catch (error) {
        failed = true;
        throw error;
      }
    }

    const downloads = await Promise.allSettled(Array.from({ length: Math.min(3, parts.length) }, downloadParts));
    const failure = downloads.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
    return combined;
  }

  async function fromModelMirror(load) {
    for (const mirror of packageMirrors) {
      try {
        return await load(mirror);
      } catch (_) { /* The next mirror serves the same pinned package version. */ }
    }
    throw new Error("The model download is unavailable.");
  }

  async function readPinnedModel(base, parts, name, report) {
    if (parts) {
      try {
        return await joinAssetParts(base, parts, report);
      } catch (_) { /* Fall back to a verified model package download. */ }
    }
    const { path, size, sha256 } = pinnedAssets[name];
    return fromModelMirror(async (mirror) => {
      report(0, size);
      const bytes = await readAsset(new URL(path, mirror), async (response) => {
        if (!response.body) return new Uint8Array(await response.arrayBuffer());
        const data = new Uint8Array(size);
        const reader = response.body.getReader();
        let received = 0;
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            data.set(value, received);
            received += value.byteLength;
            report(received, size);
          }
        } finally {
          reader.releaseLock();
        }
        if (received !== size) throw new Error("Incomplete AI file");
        return data;
      }, 0, 60000);
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      const digest = Array.from(hash, (value) => value.toString(16).padStart(2, "0")).join("");
      if (bytes.byteLength !== size || digest !== sha256) throw new Error("Unexpected AI file");
      report(size, size);
      return bytes;
    });
  }

  function loadModels(report) {
    if (!models) {
      models = (async () => {
        const indexUrl = new URL(panel.dataset.modelAssets, window.location.href);
        const parts = await withRetry((attempt) => readAsset(indexUrl, (response) => response.json(), attempt), 1)
          .catch(() => null);
        if (!window.faceapi) {
          const runtime = await readPinnedModel(indexUrl, parts?.runtime, "runtime", (done, total) => report("AI tools", done, total));
          const runtimeUrl = URL.createObjectURL(new Blob([runtime], { type: "application/javascript" }));
          try {
            await new Promise((resolve, reject) => {
              const script = document.createElement("script");
              script.src = runtimeUrl;
              script.onload = resolve;
              script.onerror = reject;
              document.head.append(script);
            });
          } finally {
            URL.revokeObjectURL(runtimeUrl);
          }
        }
        const api = window.faceapi;
        const folder = panel.dataset.modelFolder;
        const manifestName = "face_recognition_model-weights_manifest.json";
        const [group] = await withRetry((attempt) => readAsset(`${folder}/${manifestName}`, (response) => response.json(), attempt), 1)
          .catch(() => fromModelMirror((mirror) => readAsset(new URL(`model/${manifestName}`, mirror), (response) => response.json())));
        const loaded = await Promise.allSettled([
          ...[api.nets.tinyFaceDetector, api.nets.faceLandmark68TinyNet].map((net) =>
            withRetry(() => net.loadFromUri(folder), 1)
              .catch(() => fromModelMirror((mirror) => net.loadFromUri(`${mirror}model`)))),
          readPinnedModel(indexUrl, parts?.recognition, "recognition", (done, total) => report("face model", done, total))
            .then((weights) => api.nets.faceRecognitionNet.loadFromWeightMap(api.tf.io.decodeWeights(weights.buffer, group.weights))),
        ]);
        const failure = loaded.find((result) => result.status === "rejected");
        if (failure) throw failure.reason;
        return api;
      })().catch(() => {
        models = undefined;
        throw new Error("The AI files could not finish downloading. Tap Search Photos to retry.");
      });
    }
    return models;
  }

  async function findFaces(api, blob, inputSize, signal) {
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      signal.throwIfAborted();
      const scale = 1600 / Math.max(image.naturalWidth, image.naturalHeight);
      let source = image;
      if (scale < 1) {
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        source = canvas;
      }
      return await api.detectAllFaces(source, new api.TinyFaceDetectorOptions({ inputSize }))
        .withFaceLandmarks(true).withFaceDescriptors();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function mediaURL(id, kind) {
    return `/quickevent/media/${encodeURIComponent(id)}?kind=${kind}`;
  }

  function renderMatches(matches) {
    const cards = new Map(Array.from(results.children, card => [card.dataset.mediaId, card]));
    results.replaceChildren(...matches.sort((a, b) => a.distance - b.distance)
      .map(({ photo }) => cards.get(photo.id) || window.quickEventMediaCard(photo)));
  }

  async function listPhotos(signal) {
    const url = new URL(panel.dataset.mediaList, window.location.origin);
    url.searchParams.set("limit", pageSize);
    const photos = new Map();
    for (let offset = 0; ; offset += pageSize) {
      url.searchParams.set("offset", offset);
      const response = await fetch(url, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Could not read this event gallery. Try again.");
      const page = await response.json();
      for (const photo of page) photos.set(photo.id, photo);
      if (page.length < pageSize) return [...photos.values()];
    }
  }

  // Only gallery descriptors live in this tab. Never cache the selfie.
  const galleryFaces = new Map();
  async function searchGallery(api, descriptor, photos, signal, matches, reportProgress) {
    const visible = new Set(photos.map(photo => photo.id));
    for (const id of galleryFaces.keys()) if (!visible.has(id)) galleryFaces.delete(id);
    const queue = new Map();
    const ahead = navigator.connection?.saveData ? 2 : 4;
    async function thumbnail(photo) {
      if (galleryFaces.has(photo.id)) return null;
      const response = await fetch(mediaURL(photo.id, "thumbnail"), { signal });
      if (!response.ok) throw new Error("Photo unavailable");
      return response.blob();
    }
    // Bound buffered images and keep only one model inference active.
    let next = 0, checked = 0, skipped = 0, lastYield = performance.now();
    for (const photo of photos) {
      signal.throwIfAborted();
      while (next < photos.length && queue.size < ahead) {
        const item = photos[next++];
        queue.set(item.id, thumbnail(item).catch(() => null));
      }
      const blob = await queue.get(photo.id);
      queue.delete(photo.id);
      signal.throwIfAborted();
      try {
        let vectors = galleryFaces.get(photo.id);
        if (!vectors) {
          if (!blob) throw new Error("Photo unavailable");
          const faces = await findFaces(api, blob, 512, signal);
          signal.throwIfAborted();
          vectors = faces.map(face => face.descriptor);
          if (galleryFaces.size < 1500) galleryFaces.set(photo.id, vectors);
        }
        const best = vectors.reduce((distance, vector) =>
          Math.min(distance, api.euclideanDistance(descriptor, vector)), Infinity);
        if (best <= matchDistance) {
          matches.push({ photo, distance: best });
          results.append(window.quickEventMediaCard(photo));
        }
        checked++;
      } catch (error) {
        signal.throwIfAborted();
        skipped++;
      }
      reportProgress(checked + skipped);
      if (performance.now() - lastYield > 50) {
        await new Promise(resolve => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
    }
    return { checked, skipped };
  }

  function formatTime(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  const permission = document.getElementById("qeSelfiePermission");
  function clearSearch() {
    currentSearch?.abort();
    galleryFaces.clear();
    permission.checked = false;
    input.value = "";
    results.replaceChildren();
    progress.hidden = true;
    selfieReady.textContent = "";
    status.textContent = "Search cleared.";
  }
  document.getElementById("qeClearPhotoSearch").addEventListener("click", clearSearch);
  permission.addEventListener("change", () => { if (!permission.checked) clearSearch(); });
  input.addEventListener("change", () => {
    results.replaceChildren();
    progress.hidden = true;
    status.textContent = "";
    permission.checked = false;
    const file = input.files?.[0];
    if (!file) {
      selfieReady.textContent = "";
      return;
    }
    const size = file.size < 1024 * 1024
      ? `${Math.max(1, Math.round(file.size / 1024))} KB`
      : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
    selfieReady.textContent = `Selfie selected on this device · ${size}`;
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const selfie = input.files?.[0];
    if (!selfie || currentSearch || !permission.checked) return;
    const controller = new AbortController();
    currentSearch = controller;
    const { signal } = controller;
    const matches = [];
    let keepSelfie = false;
    const started = performance.now();
    let scanStarted;
    let total = 0;
    let processed = 0;
    function updateTime(running) {
      timing.textContent = `Elapsed ${formatTime(Math.floor((performance.now() - started) / 1000))}`;
      if (running && processed >= 2 && processed < total) {
        const remaining = Math.ceil((performance.now() - scanStarted) * (total - processed) / processed / 1000);
        timing.textContent += ` · About ${formatTime(remaining)} left`;
      }
    }
    start.disabled = true;
    input.disabled = true;
    stop.hidden = false;
    progress.hidden = false;
    bar.hidden = false;
    bar.removeAttribute("value");
    count.textContent = "";
    updateTime(true);
    const timer = window.setInterval(() => updateTime(true), 500);
    results.replaceChildren();
    status.textContent = "Loading photo search…";
    try {
      const api = await loadModels((stage, done, total) => {
        if (signal.aborted) return;
        const percent = Math.floor(100 * done / total);
        status.textContent = `Loading ${stage}…`;
        bar.value = percent;
        count.textContent = `${Math.round(done / 1024)} of ${Math.round(total / 1024)} KB · ${percent}%`;
      });
      signal.throwIfAborted();
      bar.removeAttribute("value");
      count.textContent = "";
      status.textContent = "Checking your selfie…";
      const selfieFaces = await findFaces(api, selfie, 416, signal).catch((error) => {
        signal.throwIfAborted();
        throw new Error("Could not read that selfie. Try a clear JPG or PNG.");
      });
      signal.throwIfAborted();
      if (selfieFaces.length !== 1) {
        throw new Error(selfieFaces.length
          ? "Choose a selfie with only your face in it."
          : "No face found. Try a clear, well-lit selfie.");
      }
      selfieReady.textContent = "Selfie ready for matching on this device.";
      status.textContent = "Loading the event photo list…";
      const photos = await listPhotos(signal);
      signal.throwIfAborted();
      total = photos.length;
      scanStarted = performance.now();
      function reportProgress(value) {
        processed = value;
        if (!total) {
          bar.hidden = true;
          return;
        }
        const percent = Math.floor(100 * processed / total);
        bar.value = percent;
        count.textContent = `${processed} of ${total} photos processed · ${percent}%`;
        updateTime(true);
      }
      reportProgress(0);
      status.textContent = "Searching event photos…";
      const { checked, skipped } = await searchGallery(api, selfieFaces[0].descriptor, photos, signal, matches, reportProgress);
      signal.throwIfAborted();
      renderMatches(matches);
      const message = matches.length ? `${matches.length} possible ${matches.length === 1 ? "match" : "matches"} found.`
        : checked ? "No close matches found. Try another selfie."
          : "No photos could be searched in this gallery yet.";
      status.textContent = skipped ? `${message} ${skipped} ${skipped === 1 ? "photo was" : "photos were"} unavailable.` : message;
    } catch (error) {
      if (signal.aborted) {
        if (permission.checked) {
          renderMatches(matches);
          status.textContent = "Search stopped.";
        }
      } else {
        keepSelfie = true;
        status.textContent = error.message;
      }
      bar.hidden = true;
    } finally {
      window.clearInterval(timer);
      updateTime(false);
      currentSearch = undefined;
      if (!keepSelfie) {
        input.value = "";
        selfieReady.textContent = "";
      }
      input.disabled = false;
      start.disabled = false;
      stop.hidden = true;
    }
  });

  stop.addEventListener("click", () => currentSearch?.abort());
  window.addEventListener("pagehide", clearSearch);
})();

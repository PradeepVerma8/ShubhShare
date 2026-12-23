(function () {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const uploadDialog = byId("uploadDialog");
  const openUpload = byId("openUpload");
  const albumSelect = byId("uploadAlbum");
  const mediaInput = byId("guestMedia");
  const drop = byId("dropZone");
  const queue = byId("uploadQueue");
  const start = byId("startUpload");
  const status = byId("uploadNotice");
  const eventSelect = byId("uploadEvent");
  let base = (uploadDialog.dataset.uploadUrl || "").replace(/session$/, "");
  let eventId = base.split("/")[3];
  const headers = uploadDialog.dataset.token ? { "X-QuickEvent-Token": uploadDialog.dataset.token } : { "X-CSRF-Token": uploadDialog.dataset.csrf };
  const chunkSize = 8 * 1024 * 1024;
  const videoLimitBytes = Number(uploadDialog.dataset.videoLimitGb) * 1024 ** 3;
  const jobs = [];
  let started = false;
  let running = 0;
  let timer;
  let measuredBytes = 0;
  let startedAt = 0;

  function formatBytes(value) {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let index = 0;
    while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
    return value.toFixed(index ? 1 : 0) + " " + units[index];
  }

  function timeLeft(seconds) {
    const s = Math.ceil(seconds);
    if (s < 60) return s + "s";
    if (s < 3600) return Math.floor(s / 60) + "m " + s % 60 + "s";
    return Math.floor(s / 3600) + "h " + Math.floor(s % 3600 / 60) + "m";
  }

  function summary() {
    const count = jobs.length;
    const total = jobs.reduce((sum, job) => sum + job.file.size, 0);
    const sent = jobs.reduce((sum, job) => sum + job.progress, 0);
    const completed = jobs.filter((job) => job.state === "completed").length;
    const failed = jobs.filter((job) => job.state === "failed").length;
    const busy = jobs.some((job) => ["waiting", "starting", "uploading", "verifying"].includes(job.state));
    const done = count > 0 && completed === count;
    const percent = total ? Math.floor(sent * 100 / total) : 0;
    const selection = count ? count + (count === 1 ? " file" : " files") + " · " + formatBytes(total) : "No files selected";
    const number = byId("selectionSummary");
    if (number.textContent !== selection) number.textContent = selection;
    albumSelect.disabled = started;
    if (eventSelect) {
      eventSelect.disabled = started;
      openUpload.hidden = !count;
      uploadDialog.dataset.busy = started ? "1" : "";
      uploadDialog.dataset.count = count;
    }
    drop.hidden = started || !byId("photoCamera").hidden;
    queue.classList.toggle("is-uploading", started);
    byId("uploadProgress").hidden = !started;
    openUpload.querySelector("span").textContent = !started ? "Upload Photos & Videos" :
      done ? "Uploads complete" : busy ? "Uploading · " + percent + "%" : failed ? "Review uploads" : "Uploads paused";
    start.disabled = !count || !albumSelect.value || !byId("photoCamera").hidden;
    start.querySelector(".qe-icon").hidden = started;
    start.querySelector("span").textContent = !started ? "Upload" : done ? "Done" : !busy && failed ? "Retry failed" : "Hide";
    if (!started) return;
    const message = done ? "Completed · Verified by Google Drive" :
      (busy && sent === total ? "Waiting for Google Drive" : completed + " of " + count + " completed") +
      (failed ? " · " + failed + " failed" : "");
    if (byId("uploadState").textContent !== message) byId("uploadState").textContent = message;
    byId("uploadPercent").textContent = percent + (done ? "%" : "% sent");
    byId("uploadBar").value = percent;
    const seconds = (performance.now() - startedAt) / 1000;
    const rate = seconds > 0 ? measuredBytes / seconds : 0;
    const remaining = jobs.reduce((sum, job) =>
      sum + (["paused", "failed"].includes(job.state) ? 0 : job.file.size - job.progress), 0);
    const metrics = rate ? formatBytes(rate) + "/s" + (remaining ? " · About " + timeLeft(remaining / rate) + " left" : "") : "";
    byId("uploadRate").textContent = busy ? metrics || "Connecting to Google Drive…" : "";
  }

  function draw(job) {
    const { row, file, state } = job;
    const percent = Math.floor(100 * job.progress / file.size);
    row.dataset.state = state;
    const label = {
      selected: "Selected", waiting: "Queued", starting: "Connecting…",
      uploading: percent === 100 ? "Waiting for Drive" : "Uploading · " + percent + "%",
      verifying: "Verifying with Drive…", completed: "Completed", failed: "Failed", paused: "Paused · " + percent + "%",
    }[state];
    row.querySelector("small").textContent = label + " · " + formatBytes(file.size);
    row.querySelector("progress").value = percent;
    row.querySelector(".qe-file-error").textContent = job.error || "";
    row.querySelectorAll("button").forEach((button) => {
      button.hidden = !({
        remove: ["selected", "waiting", "failed"], pause: ["uploading"],
        resume: ["paused"], retry: ["failed"], cancel: ["paused", "uploading"],
      }[button.dataset.action].includes(state));
    });
  }

  // Only decode visible selections. The canvas is a small, in-memory display copy.
  function previewFile(job) {
    const media = document.createElement(job.video ? "video" : "img");
    const url = URL.createObjectURL(job.file);
    const release = () => {
      if (!job.release) return;
      job.release = null;
      media.removeAttribute("src");
      if (job.video) media.load();
      URL.revokeObjectURL(url);
    };
    job.release = release;
    media.addEventListener("error", release, { once: true });
    media.addEventListener(job.video ? "seeked" : "load", () => {
      if (!job.release) return;
      const canvas = document.createElement("canvas");
      const w = media.videoWidth || media.naturalWidth;
      const h = media.videoHeight || media.naturalHeight;
      const side = Math.min(w, h);
      canvas.width = canvas.height = 160;
      try {
        const context = canvas.getContext("2d");
        context.drawImage(media, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 160, 160);
        // Flush deferred video painting before releasing the decoder and its blob URL.
        if (job.video) context.getImageData(0, 0, 1, 1);
        job.row.querySelector(".qe-file-thumb").prepend(canvas);
        job.row.querySelector(".qe-no-preview").hidden = true;
      } finally { release(); }
    }, { once: true });
    if (job.video) {
      media.muted = media.playsInline = true;
      media.preload = "auto";
      // Seek past a blank first frame, then draw only once the decoder has a frame.
      media.addEventListener("loadedmetadata", () => {
        media.currentTime = Math.min(0.25, media.duration / 2 || 0);
      }, { once: true });
    }
    media.src = url;
  }

  const previews = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      previews.unobserve(entry.target);
      const job = jobs.find((item) => item.row === entry.target);
      if (job) previewFile(job);
    }
  }, { root: uploadDialog.querySelector(".qe-upload-body"), rootMargin: "100px" });

  function queueFiles(files) {
    if (started) return;
    let skipped = 0;
    const keys = new Set(jobs.map((job) => job.fingerprint));
    for (const file of files) {
      const fingerprint = file.name + ":" + file.size + ":" + file.lastModified;
      const video = /\.(mp4|mov|m4v|mkv|avi|webm|3gp)$/i.test(file.name);
      if (keys.has(fingerprint) || !file.size || (video && file.size > videoLimitBytes) ||
          (!video && !/\.(jpe?g|png|webp|bmp|gif|heic|tiff?)$/i.test(file.name))) {
        skipped++;
        continue;
      }
      keys.add(fingerprint);
      const row = byId("uploadItem").content.firstElementChild.cloneNode(true);
      const job = { row, file, video, fingerprint, state: "selected", progress: 0 };
      row.title = file.name;
      row.querySelector("strong").textContent = file.name;
      row.querySelector(".qe-play").hidden = !video;
      row.querySelector(".qe-no-preview").hidden = video;
      row.querySelector(".qe-remove").setAttribute("aria-label", "Remove " + file.name);
      row.querySelector("progress").setAttribute("aria-label", file.name);
      jobs.push(job);
      draw(job);
      queue.append(row);
      previews.observe(row);
    }
    status.textContent = skipped ? "Skipped " + skipped + " file(s). Check for duplicates, empty files, unsupported formats or oversized videos." : "";
    summary();
  }

  function discard(job) {
    previews.unobserve(job.row);
    job.release?.();
    job.row.remove();
    jobs.splice(jobs.indexOf(job), 1);
  }
  function reset() {
    for (const job of [...jobs]) discard(job);
    started = false;
    status.textContent = "";
    summary();
  }
  function selectCurrentAlbum() {
    if (started) return;
    const current = byId("galleryAlbum")?.value;
    const preferred = Array.from(albumSelect.options).find((option) => option.value === current);
    albumSelect.value = (preferred || albumSelect.options[0]).value;
  }
  byId("galleryAlbum")?.addEventListener("change", selectCurrentAlbum);
  openUpload.addEventListener("click", () => {
    if (!eventSelect && !jobs.length) selectCurrentAlbum();
    uploadDialog.showModal();
  });
  function closeDialog() {
    if (uploadDialog.classList.contains("closing")) return;
    uploadDialog.classList.add("closing");
    closeCamera();
    const finish = () => {
      uploadDialog.close();
      uploadDialog.classList.remove("closing");
      if (started && jobs.every((job) => job.state === "completed")) reset();
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) finish();
    else setTimeout(finish, 170);
  }
  uploadDialog.addEventListener("cancel", (event) => { event.preventDefault(); closeDialog(); });
  uploadDialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-close-dialog]") || event.target === uploadDialog) closeDialog();
  });
  mediaInput.addEventListener("change", () => {
    queueFiles(mediaInput.files);
    mediaInput.value = "";
  });
  byId("chooseUploadFiles").addEventListener("click", () => mediaInput.click());
  uploadDialog.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (!started && !drop.hidden) drop.classList.add("dragging");
  });
  uploadDialog.addEventListener("dragleave", (event) => {
    if (!uploadDialog.contains(event.relatedTarget)) drop.classList.remove("dragging");
  });
  uploadDialog.addEventListener("drop", (event) => {
    event.preventDefault();
    drop.classList.remove("dragging");
    if (!drop.hidden) queueFiles(event.dataTransfer.files);
  });

  const cameraButton = document.getElementById("openCamera");
  const panel = document.getElementById("photoCamera");
  const preview = document.getElementById("cameraPreview");
  const capture = document.getElementById("capturePhoto");
  const close = document.getElementById("closeCamera");
  let cameraRequest = 0;

  function closeCamera() {
    cameraRequest++;
    preview.srcObject?.getTracks().forEach((track) => track.stop());
    preview.srcObject = null;
    panel.hidden = true;
    summary();
    cameraButton.setAttribute("aria-expanded", "false");
    capture.disabled = true;
    status.textContent = "";
  }

  cameraButton.addEventListener("click", async () => {
    if (!panel.hidden) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = "Open this gallery over HTTPS in your phone's browser to use the camera.";
      return;
    }
    const requestId = ++cameraRequest;
    panel.hidden = false;
    summary();
    cameraButton.setAttribute("aria-expanded", "true");
    status.textContent = "Opening camera…";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (requestId !== cameraRequest) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      preview.srcObject = stream;
      const track = stream.getVideoTracks()[0];
      track?.addEventListener("ended", () => {
        if (requestId === cameraRequest) closeCamera();
      }, {once:true});
      await preview.play();
      if (requestId !== cameraRequest) return;
      if (track?.readyState !== "live" || !preview.videoWidth) throw new Error();
      status.textContent = "";
      capture.disabled = false;
      capture.focus();
    } catch (error) {
      if (requestId !== cameraRequest) return;
      closeCamera();
      status.textContent = error.name === "NotAllowedError"
        ? "Allow camera access in your browser, then tap Take Photo again."
        : "Camera unavailable. Check whether another app is using it, then try again.";
    }
  });

  capture.addEventListener("click", () => {
    if (!preview.videoWidth || !preview.videoHeight) return;
    const frame = document.createElement("canvas");
    frame.width = preview.videoWidth;
    frame.height = preview.videoHeight;
    const context = frame.getContext("2d");
    if (!context) {
      status.textContent = "Unable to capture a photo in this browser.";
      return;
    }
    capture.disabled = true;
    const requestId = cameraRequest;
    context.drawImage(preview, 0, 0);
    frame.toBlob((blob) => {
      if (requestId !== cameraRequest) return;
      if (!blob) {
        status.textContent = "Unable to capture the photo. Try again.";
        capture.disabled = false;
        return;
      }
      closeCamera();
      queueFiles([new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" })]);
    }, "image/jpeg", 0.9);
  });

  close.addEventListener("click", () => {
    closeCamera();
    cameraButton.focus();
  });
  window.addEventListener("pagehide", closeCamera);

  // Persist only the resumable session identifier, never file contents.
  function remember(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (_) { /* Storage is optional for retrying in the same tab. */ }
  }

  async function uploadRequest(path, data) {
    const options = data ? {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    } : { headers, cache: "no-store" };
    const response = await fetch(base + path, options);
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success !== true) {
      throw Object.assign(new Error(result.error || "Upload request failed (" + response.status + ")."), { status: response.status });
    }
    return result;
  }

  function uploadChunk(job, offset) {
    const blob = job.file.slice(offset, offset + chunkSize);
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      job.xhr = xhr;
      xhr.open("PUT", base + job.mediaId + "/chunk");
      for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.setRequestHeader("Content-Range", "bytes " + offset + "-" + (offset + blob.size - 1) + "/" + job.file.size);
      let previous = 0;
      function transferred(loaded) {
        measuredBytes += Math.max(0, loaded - previous);
        previous = loaded;
        job.progress = offset + loaded;
        draw(job);
        summary();
      }
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) transferred(event.loaded);
      };
      xhr.onload = () => {
        let result = {};
        try { result = JSON.parse(xhr.responseText); } catch (_) { /* Invalid server response */ }
        if (xhr.status === 409 && Number.isSafeInteger(result.next_offset)) return resolve(result);
        if (xhr.status < 200 || xhr.status >= 300 || result.success !== true) {
          return reject(new Error(result.error || "Chunk upload failed (" + xhr.status + ")."));
        }
        if (previous < blob.size) transferred(blob.size);
        resolve(result);
      };
      xhr.onerror = () => reject(new Error("Connection interrupted. Retry to resume."));
      xhr.onabort = () => reject(new DOMException("Upload paused", "AbortError"));
      xhr.send(blob);
    });
  }

  async function run(job) {
    job.state = "starting";
    draw(job);
    try {
      if (!job.mediaId) {
        try { job.mediaId = localStorage.getItem(job.key); } catch (_) { /* In-memory session only */ }
      }
      if (job.mediaId && !job.driveId) {
        try {
          const recovered = await uploadRequest(job.mediaId + "/status");
          job.driveId = recovered.completed_file?.id;
          job.progress = recovered.next_offset;
        } catch (error) {
          if (![404, 410].includes(error.status)) throw error;
          job.mediaId = null;
          remember(job.key, null);
        }
      }
      if (!job.mediaId) {
        const result = await uploadRequest("session", {
          filename: job.file.name, size: job.file.size, mime_type: job.file.type, album_id: job.albumId,
        });
        if (!result.media_id) throw new Error("Missing Google Drive upload session.");
        job.mediaId = result.media_id;
        job.progress = 0;
        remember(job.key, job.mediaId);
      }
      let conflicts = 0;
      while (!job.driveId && job.progress < job.file.size) {
        job.state = "uploading";
        draw(job);
        const offset = job.progress;
        const result = await uploadChunk(job, offset);
        job.xhr = null;
        if (!Number.isSafeInteger(result.next_offset) || result.next_offset < 0 || result.next_offset > job.file.size ||
            (result.next_offset <= offset && ++conflicts > 2)) {
          throw new Error("Drive could not confirm the transfer position. Retry to resume.");
        }
        job.progress = result.next_offset;
        job.driveId = result.completed_file?.id;
      }
      job.state = "verifying";
      draw(job);
      summary();
      if (!job.driveId) {
        const current = await uploadRequest(job.mediaId + "/status");
        job.driveId = current.completed_file?.id;
      }
      if (!job.driveId) throw new Error("Google Drive has not confirmed the complete file yet.");
      const verified = await uploadRequest(job.mediaId + "/complete", { drive_file_id: job.driveId });
      if (verified.drive_file_id !== job.driveId && !verified.duplicate) throw new Error("Drive verification was incomplete.");
      job.state = "completed";
      job.progress = job.file.size;
      remember(job.key, null);
      document.dispatchEvent(new Event("qe-upload-complete"));
      for (const key of ["total", job.video ? "videos" : "photos"]) {
        const stat = document.querySelector('[data-stat="' + key + '"]');
        if (stat && !verified.duplicate) stat.textContent = Number(stat.textContent) + 1;
      }
    } catch (error) {
      if (job.cancelled) {
        if (job.mediaId) void uploadRequest(job.mediaId + "/cancel", {}).catch(() => {});
        remember(job.key, null);
        discard(job);
      } else if (error.name === "AbortError") job.state = "paused";
      else {
        job.state = "failed";
        job.error = error.message;
      }
    } finally {
      job.xhr = null;
      draw(job);
      running--;
      pump();
    }
  }

  function pump() {
    while (running < 2) {
      const job = jobs.find((item) => item.state === "waiting");
      if (!job) break;
      if (!timer) {
        measuredBytes = 0;
        startedAt = performance.now();
        timer = setInterval(summary, 500);
      }
      running++;
      void run(job);
    }
    if (!running) {
      clearInterval(timer);
      timer = null;
    }
    if (!jobs.length) started = false;
    summary();
    if (started && !running && jobs.every((job) => job.state === "completed")) {
      if (uploadDialog.open) closeDialog();
      else reset();
    }
  }

  function enqueue(job) {
    if (!job.key) {
      job.albumId = albumSelect.value;
      job.key = "quickevent-upload:" + eventId + ":" + job.albumId + ":" + job.fingerprint;
    }
    job.error = "";
    job.state = "waiting";
    draw(job);
  }
  start.addEventListener("click", () => {
    if (started && (running || !jobs.some((job) => job.state === "failed"))) {
      closeDialog();
      return;
    }
    if (eventSelect && !started) {
      if (!eventSelect.value || !albumSelect.value) return;
      eventId = eventSelect.value;
      base = "/quickevent/event/" + encodeURIComponent(eventId) + "/upload/";
    }
    status.textContent = "";
    started = true;
    jobs.filter((job) => ["selected", "failed"].includes(job.state)).forEach(enqueue);
    uploadDialog.querySelector(".qe-upload-body").scrollTop = 0;
    pump();
  });
  queue.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const job = jobs.find((item) => item.row.contains(button));
    if (!job) return;
    switch (button.dataset.action) {
      case "pause":
        job.xhr?.abort();
        return;
      case "resume":
      case "retry":
        enqueue(job);
        break;
      case "cancel":
      case "remove":
        if (job.state === "uploading" && job.xhr) {
          job.cancelled = true;
          job.xhr.abort();
          return;
        }
        if (job.mediaId && !job.driveId) {
          void uploadRequest(job.mediaId + "/cancel", {}).catch(() => {});
          remember(job.key, null);
        }
        discard(job);
        break;
    }
    pump();
  });
})();

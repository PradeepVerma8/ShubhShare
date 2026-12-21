(function () {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const gallery = byId("qeGallery");
  const album = byId("galleryAlbum");
  const sort = byId("gallerySort");
  const filters = document.querySelectorAll(".qe-filter button");
  const status = byId("galleryStatus");
  const more = byId("loadMoreMedia");
  const empty = byId("emptyGallery");
  const viewer = byId("mediaDialog");
  const content = byId("mediaContent");
  const dialogStatus = byId("mediaDialogStatus");
  const prev = byId("previousMedia");
  const next = byId("nextMedia");
  const moveForm = byId("moveMediaForm");
  const moveAlbum = byId("moveMediaAlbum");
  const moveButton = byId("moveMediaButton");
  const deleteButton = byId("deleteMediaButton");
  let filter = "";
  let total = 0;
  let request;
  let activeCard;
  let managing = false;
  let navigating = false;

  document.querySelector("[data-theme-toggle]").addEventListener("click", () => {
    window.setQuickShareTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
  const date = document.querySelector(".qe-meta time");
  if (date && !isNaN(Date.parse(date.dateTime))) {
    date.textContent = new Date(date.dateTime).toLocaleDateString("en-GB", {
      day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
    });
  }
  byId("togglePhotoSearch")?.addEventListener("click", (event) => {
    const panel = byId("qePhotoSearch");
    panel.hidden = !panel.hidden;
    event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
  });

  function mediaURL(id, kind) {
    return "/quickevent/media/" + encodeURIComponent(id) + "?kind=" + kind;
  }

  function makeMediaCard(item) {
    const card = byId("mediaCard").content.firstElementChild.cloneNode(true);
    const video = item.media_type === "video";
    Object.assign(card.dataset, {
      mediaId: item.id, album: item.album_id, mediaType: item.media_type, title: item.original_name,
    });
    const link = card.querySelector(".qe-media-preview");
    link.href = mediaURL(item.id, "preview");
    link.setAttribute("aria-label", (video ? "Play " : "View ") + item.original_name);
    card.querySelector(".qe-play").hidden = !video;
    card.querySelector(".qe-no-preview").hidden = video;
    const download = card.querySelector(".qe-card-download");
    if (download) {
      download.href = mediaURL(item.id, "original");
      download.setAttribute("aria-label", "Download " + item.original_name);
      download.title = "Download original";
    }
    const image = card.querySelector("img");
    image.alt = item.original_name;
    const thumb = mediaURL(item.id, "thumbnail");
    let retries = 0;
    image.onload = () => card.classList.add("is-ready");
    image.onerror = () => {
      if (retries >= 3) return;
      // Drive may still be preparing a thumbnail for a newly verified upload.
      setTimeout(() => {
        if (card.isConnected) image.src = thumb + "&retry=" + (++retries);
      }, 5000 * (retries + 1));
    };
    image.src = thumb;
    return card;
  }
  // Search matches use the same preview and permission-gated download links.
  window.quickEventMediaCard = makeMediaCard;

  function updateCounts(albums) {
    const options = new Map(Array.from(album.options, (option) => [option.value, option]));
    let photos = 0;
    let videos = 0;
    for (const entry of albums) {
      const option = options.get(entry.id);
      if (option) option.textContent = entry.name + (entry.hidden ? " (hidden)" : "") + " · " + entry.media_count;
      if (album.value ? entry.id === album.value : !entry.hidden) {
        photos += entry.photos;
        videos += entry.videos;
      }
    }
    byId("photoCount").textContent = photos.toLocaleString() + (photos === 1 ? " photo" : " photos");
    byId("videoCount").textContent = videos.toLocaleString() + (videos === 1 ? " video" : " videos");
    total = filter === "image" ? photos : filter === "video" ? videos : photos + videos;
  }

  function showPage(page, append = false) {
    updateCounts(page.albums);
    const cards = new Map(Array.from(gallery.children, (card) => [card.dataset.mediaId, card]));
    if (append) {
      for (const item of page.media) {
        if (!cards.has(item.id)) gallery.append(makeMediaCard(item));
      }
    } else {
      // Keep already decoded thumbnails and focus intact on background refreshes.
      page.media.forEach((item, i) => {
        const card = cards.get(item.id) || makeMediaCard(item);
        card.dataset.album = item.album_id;
        if (gallery.children[i] !== card) gallery.insertBefore(card, gallery.children[i] || null);
      });
      while (gallery.childElementCount > page.media.length) gallery.lastElementChild.remove();
    }
    more.hidden = gallery.childElementCount >= total;
    empty.hidden = gallery.childElementCount > 0;
    if (!empty.hidden) {
      if (byId("firstAlbum")) {
        empty.querySelector("h2").textContent = "Create your first album";
        empty.querySelector("p").textContent = "Name an album to start uploading photos and videos.";
        return;
      }
      empty.querySelector("h2").textContent = filter === "video" ? "No videos yet" :
        filter === "image" ? "No photos yet" : "No memories yet";
      empty.querySelector("p").textContent = filter ? "Try another filter or album." :
        byId("openUpload") ? "Upload photos and videos to start this collection." :
          "Photos and videos will appear here as they’re added.";
    }
  }

  async function loadPage(mode = "reset") {
    const append = mode === "more";
    const refresh = mode === "refresh";
    if (refresh && (request || viewer.open || document.hidden)) return;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const url = new URL(gallery.dataset.list, location.origin);
    const count = gallery.childElementCount;
    const limit = refresh ? Math.max(50, count) : 50;
    url.search = new URLSearchParams({
      ...(new URLSearchParams(location.search).get("preview") === "1" ? {preview:"1"} : {}),
      gallery: "1", album: album.value, type: filter, sort: sort.value,
    });
    if (mode === "reset") {
      gallery.replaceChildren();
      empty.hidden = more.hidden = true;
      status.textContent = "Loading memories…";
    }
    more.disabled = true;
    try {
      const page = { media: [] };
      // Reconcile just the loaded portion when polling a large collection.
      do {
        const size = Math.min(refresh && !page.media.length ? 50 : 200, limit - page.media.length);
        url.searchParams.set("limit", size);
        url.searchParams.set("offset", (append ? count : 0) + page.media.length);
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 403 ?
          "Access expired. Reopen the gallery to sign in." : "Could not load this gallery.");
        const data = await response.json();
        if (refresh && !page.media.length && count > size) {
          const previousTotal = total;
          updateCounts(data.albums);
          const unchanged = data.media.length === size && data.media.every((item, i) => {
            const loaded = gallery.children[i].dataset;
            return item.id === loaded.mediaId && item.album_id === loaded.album;
          });
          if (unchanged && total === previousTotal) return true;
        }
        page.albums = data.albums;
        page.media.push(...data.media);
        if (data.media.length < size) break;
      } while (page.media.length < limit);
      if (controller.signal.aborted) return;
      showPage(page, append);
      status.textContent = "";
      return true;
    } catch (error) {
      if (controller.signal.aborted) return;
      if (!refresh || !count) {
        status.textContent = error.message;
        more.hidden = false;
      }
      return false;
    } finally {
      if (controller === request) {
        request = null;
        more.disabled = false;
      }
    }
  }

  showPage(JSON.parse(byId("galleryPage").textContent));
  more.addEventListener("click", () => loadPage("more"));
  sort.addEventListener("change", () => loadPage());
  album.addEventListener("change", () => {
    const url = new URL(location.href);
    if (album.value) url.searchParams.set("album", album.value);
    else url.searchParams.delete("album");
    history.replaceState(null, "", url);
    void loadPage();
  });
  filters.forEach((button) => button.addEventListener("click", () => {
    if (filter === button.dataset.type) return;
    filter = button.dataset.type;
    filters.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    void loadPage();
  }));

  let refreshTimer;
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => loadPage("refresh"), 450);
  }
  document.addEventListener("qe-upload-complete", scheduleRefresh);
  document.addEventListener("visibilitychange", scheduleRefresh);
  setInterval(() => {
    if (navigator.onLine && !document.hidden && !viewer.open) loadPage("refresh");
  }, 30000);
  window.addEventListener("online", scheduleRefresh);

  const play = byId("playGallery");
  const expand = byId("expandGallery");
  let playing = false, slideTimer;
  function slideshow(on) {
    clearTimeout(slideTimer);
    playing = on;
    play.setAttribute("aria-pressed", String(on));
    play.textContent = on ? "Pause slideshow" : "Start slideshow";
    if (on && !content.classList.contains("loading")) queueSlide();
  }
  function queueSlide() {
    clearTimeout(slideTimer);
    if (!playing || document.hidden || content.querySelector("video:not([data-ended])")) return;
    slideTimer = setTimeout(async () => {
      if (!playing || !viewer.open || document.hidden) return;
      if (next.disabled) return slideshow(false);
      const from = activeCard;
      await navigate(1);
      if (activeCard === from) slideshow(false);
    }, 5000);
  }
  play.addEventListener("click", () => slideshow(!playing));
  document.addEventListener("visibilitychange", () => { if (document.hidden) slideshow(false); });
  // Fullscreen the document. A modal dialog itself cannot enter the Fullscreen API.
  if (document.fullscreenEnabled) {
    expand.hidden = false;
    expand.addEventListener("click", async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { dialogStatus.textContent = "Full screen is unavailable on this device."; }
    });
    document.addEventListener("fullscreenchange", () => {
      expand.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
    });
  }

  function clearPreview() {
    clearTimeout(slideTimer);
    const video = content.querySelector("video");
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    content.replaceChildren();
  }

  function showPreview(card) {
    clearPreview();
    activeCard = card;
    const { mediaId, title, mediaType, album: albumId } = card.dataset;
    const index = Array.from(card.parentElement.children).indexOf(card);
    const length = card.parentElement === gallery ? total : card.parentElement.childElementCount;
    byId("mediaDialogTitle").textContent = title;
    byId("mediaPosition").textContent = (index + 1) + " / " + length;
    prev.disabled = index === 0;
    next.disabled = index + 1 >= length;
    dialogStatus.textContent = "";
    const video = mediaType === "video";
    const media = document.createElement(video ? "video" : "img");
    if (video) {
      media.addEventListener("ended", () => {
        if (media.parentElement !== content) return;
        media.dataset.ended = "true";
        queueSlide();
      });
      media.controls = media.playsInline = media.autoplay = true;
      if (!byId("mediaDownload")) media.setAttribute("controlslist", "nodownload");
      media.poster = mediaURL(mediaId, "thumbnail");
    } else {
      media.alt = title;
    }
    content.classList.add("loading");
    const ready = () => {
      if (media.parentElement !== content) return;
      content.classList.remove("loading");
      queueSlide();
    };
    media.addEventListener(video ? "loadeddata" : "load", ready);
    media.addEventListener("error", () => {
      if (media.parentElement !== content) return;
      ready();
      slideshow(false);
      dialogStatus.textContent = "Preview unavailable. Check your connection and reopen this item.";
    });
    content.append(media);
    media.src = mediaURL(mediaId, "preview");
    byId("mediaFullView").href = media.src;
    if (byId("mediaDownload")) byId("mediaDownload").href = mediaURL(mediaId, "original");
    if (moveForm) {
      moveForm.parentElement.open = false;
      moveAlbum.value = albumId;
      moveButton.disabled = true;
    }
    if (!viewer.open) viewer.showModal();
  }

  document.addEventListener("click", (event) => {
    const card = event.target.closest("[data-media-dialog]")?.closest(".qe-media");
    if (!card || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!managing) showPreview(card);
  });
  viewer.querySelector("[data-close-dialog]").addEventListener("click", () => viewer.close());
  viewer.addEventListener("close", () => {
    slideshow(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    clearPreview();
    activeCard = null;
    scheduleRefresh();
  });
  async function navigate(direction) {
    if (!activeCard || managing || navigating || (direction > 0 ? next : prev).disabled) return;
    const from = activeCard;
    if (direction > 0 && !from.nextElementSibling && from.parentElement === gallery) {
      navigating = true;
      dialogStatus.textContent = "Loading more memories…";
      const loaded = await loadPage("more");
      navigating = false;
      if (!viewer.open || activeCard !== from) return;
      dialogStatus.textContent = loaded ? "" : "Unable to load more. Try again.";
    }
    const target = direction > 0 ? from.nextElementSibling : from.previousElementSibling;
    if (target) showPreview(target);
  }
  prev.addEventListener("click", () => navigate(-1));
  next.addEventListener("click", () => navigate(1));
  viewer.addEventListener("keydown", (event) => {
    if (event.target.closest("select, video") || event.altKey || event.ctrlKey || event.metaKey) return;
    if (["ArrowRight", "ArrowLeft"].includes(event.key)) {
      event.preventDefault();
      void navigate(event.key === "ArrowRight" ? 1 : -1);
    }
  });
  let swipe;
  content.addEventListener("touchstart", (event) => {
    swipe = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  content.addEventListener("touchend", (event) => {
    if (!swipe || event.touches.length) return;
    const dx = event.changedTouches[0].clientX - swipe.clientX;
    const dy = event.changedTouches[0].clientY - swipe.clientY;
    swipe = null;
    if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.6) void navigate(dx < 0 ? 1 : -1);
  }, { passive: true });

  if (!moveForm) return;
  moveAlbum.addEventListener("change", () => {
    moveButton.disabled = managing || !moveAlbum.value || moveAlbum.value === activeCard?.dataset.album;
  });
  async function manage(action, body) {
    if (!activeCard || managing) return;
    const { mediaId } = activeCard.dataset;
    const destination = moveAlbum.value;
    managing = moveButton.disabled = deleteButton.disabled = moveAlbum.disabled = true;
    dialogStatus.textContent = action === "move" ? "Moving…" : "Deleting…";
    try {
      const response = await fetch("/quickevent/manage/media/" + encodeURIComponent(mediaId) + "/" + action,
        { method: "POST", headers: { "X-CSRF-Token": moveForm.dataset.csrf }, body });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Unable to update this media.");
      const hidden = moveAlbum.selectedOptions[0].dataset.hidden === "1";
      document.querySelectorAll(".qe-media").forEach((card) => {
        if (card.dataset.mediaId !== mediaId) return;
        const outsideAlbum = gallery.contains(card) && album.value ? destination !== album.value : hidden;
        if (action === "delete" || outsideAlbum) {
          card.remove();
        } else card.dataset.album = destination;
      });
      viewer.close();
      status.textContent = action === "move" ? "Media moved." : "Media deleted.";
    } catch (error) {
      dialogStatus.textContent = status.textContent = error.message;
    } finally {
      managing = deleteButton.disabled = moveAlbum.disabled = false;
      moveButton.disabled = !moveAlbum.value || moveAlbum.value === activeCard?.dataset.album;
    }
  }
  moveForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!moveAlbum.value || moveAlbum.value === activeCard?.dataset.album) return;
    const body = new URLSearchParams();
    body.set("album_id", moveAlbum.value);
    void manage("move", body);
  });
  deleteButton.addEventListener("click", () => {
    if (window.confirm("Delete this media from Google Drive and the gallery? This cannot be undone.")) {
      void manage("delete");
    }
  });
})();

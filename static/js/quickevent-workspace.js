(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const boot = JSON.parse($("workspaceData").textContent);
  const content = $("workspaceContent");
  const side = $("workspaceSide");
  const editor = $("newEventForm");
  const form = $("actionForm");
  const upload = $("uploadDialog");
  const root = document.documentElement;
  let { events, drive } = boot;
  let section, selected, tab, current, action, editing, refreshId = 0;
  let latestDrive = 0;
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[c]);
  const icon = name => `<svg class="qe-icon" aria-hidden="true" viewBox="0 0 24 24"><use href="#qe-${name}"/></svg>`;
  const option = (id, text, idNow) => `<option value="${escape(id)}" ${id === idNow ? "selected" : ""}>${escape(text)}</option>`;
  const active = e => !e.archived && e.drive_status === "ready";
  const find = id => events.find(e => e.id === id);
  const gallery = e => "/quickevent/event/" + encodeURIComponent(e.id);
  const manage = e => "/quickevent/manage/event/" + encodeURIComponent(e.id);
  const albumUrl = a => "/quickevent/manage/album/" + encodeURIComponent(a.id);
  const thumb = id => "/quickevent/media/" + encodeURIComponent(id) + "?kind=thumbnail";
  const link = (url, label, glyph="", cls="secondary", attrs="") =>
    `<a href="${escape(url)}" class="button ${cls}" ${attrs}>${glyph ? icon(glyph) : ""}${escape(label)}</a>`;
  const btn = (name, label, glyph="", cls="secondary", attrs="") =>
    `<button type="button" data-do="${name}" class="${cls}" ${attrs}>${glyph ? icon(glyph) : ""}${escape(label)}</button>`;
  const external = 'target="_blank" rel="noopener noreferrer"';
  const create = (label="Create New Event") => btn("create", label, "plus", "primary");
  const connect = () => link(boot.connect, drive.linked ? "Reconnect Google Drive" : "Connect Google Drive", "", "primary");
  const niceDate = date => date ? new Date(date+"T00:00:00").toLocaleDateString("en-GB", {day:"numeric",month:"short",year:"numeric"}) : "";
  const title = (text, subtitle="") => `<h1>${escape(text)}</h1>${subtitle ? `<p>${escape(subtitle)}</p>` : ""}`;
  const photo = (src, cls="", alt="") => `<img class="${cls}" alt="${escape(alt)}" src="${escape(src)}" loading="lazy" referrerpolicy="no-referrer">`;
  const totals = () => events.reduce((s,e) => {
    if (e.drive_status === "ready") {
      s.events++; s.photos+=e.photos; s.videos+=e.videos; s.guest_visits+=e.guest_visits;
    }
    return s;
  }, {events:0, photos:0, videos:0, guest_visits:0});
  function toast(message, error=false) {
    const note = document.createElement("div");
    note.textContent = message;
    note.className = error ? "error" : "";
    $("notices").append(note);
    setTimeout(() => note.remove(), error ? 8500 : 4400);
  }
  $("appearance").onclick = () => window.setQuickShareTheme(root.dataset.theme === "dark" ? "light" : "dark");
  async function api(path, body, method = body ? "POST" : "GET") {
    const headers = {Accept:"application/json", "X-CSRF-Token":boot.csrf};
    const response = await fetch(path, {headers, method, body, cache:"no-store"});
    if (response.status === 401) {
      location.replace(boot.login);
      throw Error("Your session has ended.");
    }
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || result.success === false) {
      throw Error(result?.error || (response.status === 404 ? "This item is no longer available." :
        "Unable to finish. Reload your workspace and try again."));
    }
    return result;
  }
  const post = (url, data={}) => api(url, new URLSearchParams(data));
  const units = bytes => {
    let i=0;
    while (bytes>=1024 && i<5) {bytes/=1024; i++;}
    return Number(bytes.toFixed(2))+" "+["B","KB","MB","GB","TB","PB"][i];
  };
  function usage() {
    if (!drive.connected) return `<p>${escape(drive.error || "Drive disconnected.")}</p>${connect()}`;
    const percent = Math.min(drive.percentage, 100);
    return `<div class="quota"><strong>${units(drive.used)}</strong> ${drive.total ? "of "+units(drive.total) : "used"}</div>
      ${drive.total ? `<progress value="${percent}" max="100" aria-label="Storage used"></progress><small>${drive.percentage}% used</small>` :
        "<small>Google did not report a storage limit.</small>"}
      <span class="connected"><i></i>Google Drive Connected</span>`;
  }
  function drivePanel() {
    return `${title("Google Drive","Your event photos and videos stay in your own Google Drive.")}
    <section class="panel drive">
      <div class="account-card">${boot.picture ? photo(boot.picture,"avatar") : `<span class="avatar">${escape(boot.initials)}</span>`}
        <div class="identity"><strong>${escape(boot.display)}</strong><small>${escape(boot.email)}</small></div>
      </div>
      <h2>Google Drive Storage</h2>${usage()}
      ${drive.connected ? `<p>${drive.total ? units(drive.available)+" available. " : ""}Usage includes other Google services.</p>` : ""}
      <div class="actions">${drive.connected ? connect() : ""}
        ${btn("storage","Refresh storage")}
        ${drive.linked ? btn("disconnect","Disconnect Google Drive","","danger") : ""}
      </div>
      ${boot.warning ? '<p role="alert">Disconnect completed locally. Remove access in your <a href="https://myaccount.google.com/connections" rel="noreferrer">Google Account</a> too.</p>' : ""}
    </section>`;
  }
  async function storage() {
    const ticket = ++latestDrive;
    let value;
    try { value = await api("/quickevent/google/status"); }
    catch (err) { value = {connected:false, linked:drive.linked, error:err.message}; }
    if (ticket !== latestDrive) return;
    drive = {...value, linked:value.linked ?? value.connected};
    $("usage").innerHTML = usage();
    if (section === "google-drive") render();
  }
  function stats(data, perEvent=false) {
    return `<div class="stats">${[
      perEvent ? ["images",data.albums.length,"Albums"] : ["days",data.events,"Total Events"],
      ["image",data.photos,"Photos"],["video",data.videos,"Videos"],["users",data.guest_visits,"Guest Visits"]
    ].map(([glyph,n,label])=>`<article>${icon(glyph)}<strong>${n.toLocaleString()}</strong><span>${label}</span></article>`).join("")}</div>`;
  }
  const empty = (heading, desc, action="", glyph="days") =>
    `<div class="empty panel">${icon(glyph)}<h2>${escape(heading)}</h2><p>${escape(desc)}</p>${action}</div>`;
  const noEvents = () => empty("Your first event starts here.", "Create your first event and start collecting memories.", create("Create Event"));
  const menu = (label, inner) => `<details class="pop more"><summary class="icon-button" aria-label="${escape(label)}">${icon("more")}</summary><div class="popup">${inner}</div></details>`;
  const eventPath = (e, page="overview") => "#my-events/"+e.id+"/"+page;
  const badge = e => {
    const status = e.drive_status !== "ready" ? "Pending" : e.archived ? "Archived" : e.available ? "Active" : "Private";
    return `<span class="badge ${status === "Active" ? "green" : ""}">${status}</span>`;
  };
  const eventImage = e => {
    const album = e.albums.find(a=>a.cover || a.recent);
    return drive.connected && active(e) && e.cover ? e.cover :
      drive.connected && active(e) && album ? thumb(album.cover || album.recent) : boot.fallback;
  };
  function eventInfo(e) {
    return `<div class="meta">${e.start_date ? icon("calendar")+escape(niceDate(e.start_date)) : ""}
      ${e.location ? icon("pin")+escape(e.location) : ""}</div>`;
  }
  function eventMenu(e) {
    return menu("Actions for "+e.name, (active(e) ?
      btn("edit","Edit Event","edit")+link(eventPath(e,"settings"),"Event Settings","settings")+
      btn("archive","Archive Event","archive") : "")+btn("delete-event","Delete Event","bin","danger"));
  }
  function eventButtons(e) {
    if (e.drive_status !== "ready") return btn("resume","Resume Drive setup","drive","primary");
    if (e.archived) return btn("restore","Restore Event","archive","primary");
    return (tab ? "" : link(eventPath(e),"Manage Event","","primary"))+
      (drive.connected ? btn("upload","Upload Photos","cloud-up") + link(gallery(e),"View Gallery","images","secondary",external) :
      link("#google-drive","Reconnect to open gallery","drive"))+link(eventPath(e,"guest-qr"),"Share QR","qr");
  }
  const countLabel = (n,label) => n.toLocaleString()+" "+label+(n===1?"":"s");
  function eventCard(e) {
    return `<article class="panel event-card" data-event="${e.id}">
      ${photo(eventImage(e), "cover")}
      <div class="event-body"><div class="row">
        <div><h3>${escape(e.name)}</h3><small>${escape(e.event_type)}</small></div>
        ${badge(e)}${eventMenu(e)}
      </div>
      ${eventInfo(e)}
      <div class="meta counts">${icon("image")}${countLabel(e.photos,"photo")} ${icon("video")}${countLabel(e.videos,"video")}
        ${icon("images")}${countLabel(e.albums.length,"album")} ${icon("users")}${countLabel(e.guest_visits,"guest visit")}</div>
      <div class="actions">${eventButtons(e)}</div></div>
    </article>`;
  }
  function home() {
    const intro = section === "overview" ?
      `${title("Welcome back, "+boot.first+" 👋","Manage your events and beautiful memories.")}
      ${stats(totals())}
      <div class="section-head"><h2>Your Events</h2>${events.length ? link("#my-events","View all","right","text-link") : ""}</div>` :
      title("My Events");
    const list = section === "overview" ? events.slice(0,3) : events;
    if (!list.length) return intro + noEvents();
    return intro + `<div class="event-list">${list.map(eventCard).join("")}</div>
      <div class="wide-create">${create("Create Event")}</div>`;
  }
  function chooser() {
    return `<label class="chooser">Select Event<select id="pickEvent">${events.filter(active).map(e=>option(e.id,e.name,current.id)).join("")}</select></label>`;
  }
  function albums(e) {
    return `<div class="section-head"><h2>Albums (${e.albums.length})</h2>${drive.connected ? btn("new-album","Create Album","plus","primary") : connect()}</div>
      ${e.albums.length ? `<div class="album-grid">${e.albums.map(a=>`<article class="panel album" data-album="${a.id}">
        ${(a.cover||a.recent) && drive.connected ? photo(thumb(a.cover||a.recent),"cover") : `<div class="cover empty-photo">${icon("images")}</div>`}
        <div class="row"><h3>${escape(a.name)}</h3>${menu("Album actions for "+a.name,
          (drive.connected ? btn("rename","Edit album","edit") + btn("visibility",a.hidden ? "Show to guests" : "Hide from guests","settings")+
            (a.photos ? btn("cover","Choose cover","image") : "") : "")+
          btn("delete-album","Delete album","bin","danger"))}</div>
        <small>${countLabel(a.photos,"photo")} · ${countLabel(a.videos,"video")}</small>
        <div class="row"><span class="badge">${a.hidden ? "Hidden" : e.available ? "Visible" : "Private"}</span>
        ${drive.connected ? btn("upload","Upload","cloud-up") : ""}</div>
      </article>`).join("")}</div>` : empty("No albums yet","Create an album to start adding photos and videos.","","images")}`;
  }
  function qrSection(e) {
    const available = e.available && drive.connected;
    return `<div class="qr-grid"><section class="panel">
      <h2>Guest QR</h2>
      ${available ? `<label>Share<select id="qrAlbum"><option value="">Entire event</option>${e.albums.filter(a=>!a.hidden).map(a=>option(a.id,a.name)).join("")}</select></label>
        <div id="qrResult"></div><p>An album link opens that album first. Guests can browse all visible albums.</p>` :
        `<p>${!drive.connected ? "Reconnect Google Drive to share." : e.guest_enabled ? "Your gallery has expired. Update its expiry date in event settings." : "Guest access is off. Enable it to create a guest link."}</p>
        ${!drive.connected ? connect() : e.guest_enabled ? btn("edit","Edit Event") : ""}`}
      </section><section class="panel">
        <h2>Guest access</h2><p>${e.guest_enabled ? (e.pin_required ? "Share the PIN separately from the link." : "Anyone with this link can view visible albums.") : "Only you can open this event."}</p>
        <div class="actions">${!e.guest_enabled || e.pin_required ? btn("share-link",e.guest_enabled?"Replace PIN with new link":"Enable guest access","qr","primary") : ""}
          ${e.guest_enabled ? btn("disable","Disable access","","danger") : ""}
          ${available ? btn("rotate","Regenerate guest link") : ""}</div>
        <label class="check"><input type="checkbox" id="downloads" ${e.guest_download?"checked":""}>Allow guest downloads</label>
        <h3>Albums visible to guests</h3>
        ${e.albums.map(a=>`<label class="check" data-album="${a.id}"><input type="checkbox" data-visible ${a.hidden?"":"checked"} ${drive.connected?"":"disabled"}>${escape(a.name)}</label>`).join("") || "<p>No albums yet.</p>"}
      </section></div>`;
  }
  function showQR(e) {
    if (!$("qrResult")) return;
    const a = $("qrAlbum").value;
    const src = gallery(e)+(a ? "/album/"+encodeURIComponent(a) : "")+"/qr";
    const guest = new URL(e.guest_url);
    const preview = new URL(gallery(e),location.origin);
    preview.searchParams.set("preview","1");
    if (a) {guest.searchParams.set("album",a); preview.searchParams.set("album",a);}
    $("qrResult").innerHTML = `${photo(src+"?inline=1","qr-image","Guest QR code")}
      <input aria-label="Guest link" id="guestLink" value="${escape(guest.href)}" readonly>
      <div class="actions">${link(src,"Download QR Code","download","primary","download")}
        ${btn("copy","Copy Guest Link","copy")}
        ${link("https://wa.me/?text="+encodeURIComponent(e.name+" "+guest.href),"Share on WhatsApp","","secondary",external)}
        ${link(preview.href,"Preview Guest Gallery","images","secondary",external)}</div>`;
  }
  function eventWorkspace(e) {
    const tabs = {overview:"Overview",albums:"Albums",photos:"All Photos",videos:"Videos","guest-qr":"Guest QR",settings:"Settings"};
    if (!tabs[tab]) tab="overview";
    let body;
    if (tab === "overview") {
      body = `<div class="actions">${eventButtons(e)}</div>${stats(e,true)}
        <article class="panel"><h2>Event details</h2><p>${escape(e.description || e.event_type)}</p>
        ${[e.bride_name,e.groom_name].filter(Boolean).map(escape).join(" &amp; ")}
        ${e.details.map(d=>`<p><strong>${escape(d.label)}</strong> · ${escape(d.value)}</p>`).join("")}
        ${btn("edit","Edit Event","edit")}</article>`;
    } else if (tab === "albums") body=albums(e);
    else if (tab === "guest-qr") body=qrSection(e);
    else if (tab === "settings") {
      body = `<section class="panel"><h2>Event Settings</h2>
        <p>${e.guest_enabled ? "PIN protected" : "Only you"} · Downloads ${e.guest_download?"on":"off"} · Face search ${e.ai_search?"on":"off"}</p>
        <div class="actions">${btn("edit","Edit Event","edit","primary") + link(eventPath(e,"guest-qr"),"Guest access","qr")}
          ${e.available && drive.connected ? btn("invite","Invite a photographer","camera") : ""}</div>
        <hr><h3>Archive or delete</h3><p>Archiving pauses guest access. Removing the event keeps the files in your Drive.</p>
        <div class="actions">${btn("archive","Archive Event","archive")+btn("delete-event","Delete Event","bin","danger")}</div></section>`;
    } else body = mediaPanel(e,tab==="photos" ? "image":"video");
    return `<div data-event="${e.id}" class="event-area">
      ${link("#my-events","My Events","left","text-link")}
      <div class="banner">${photo(eventImage(e),"cover")}<div><h1>${escape(e.name)}</h1>${eventInfo(e)}</div></div>
      <nav aria-label="Event sections" class="tabs">${Object.entries(tabs).map(([key,label])=>
        `<a href="${eventPath(e,key)}" ${tab===key?'aria-current="page"':""}>${label}</a>`).join("")}</nav>
      ${body}</div>`;
  }
  function mediaPanel(e,type) {
    if (!drive.connected) return empty("Google Drive unavailable",drive.error,connect(),"drive");
    return `<div class="section-head"><h2>${type==="image"?"All Photos":type==="video"?"Videos":"Recent uploads"}</h2>
      ${btn("upload","Upload Photos","cloud-up","primary")}</div>
      <div class="media-grid" id="mediaList"><div class="skeleton"></div></div>`;
  }
  async function mediaPage(e, holder, type="", album="", offset=0) {
    const params = new URLSearchParams({album,type,limit:36,offset});
    try {
      const items = await api(gallery(e)+"/api/media?"+params);
      if (!holder.isConnected) return;
      if (!offset) holder.replaceChildren();
      holder.querySelector(".load-more")?.remove();
      const picker = !!album;
      if (!offset && !items.length) {
        holder.innerHTML = empty("No media yet","Uploaded files will appear here.","","images");
        return;
      }
      for (const item of items) {
        const img=photo(thumb(item.id),"cover",item.original_name);
        const name=escape(item.original_name);
        holder.insertAdjacentHTML("beforeend",picker ?
          `<button type="button" class="pick-cover" data-choice="${item.id}">${img}<span>${name}</span></button>` :
          `<article><a href="/quickevent/media/${item.id}?kind=preview" ${external}>${img}</a>
           <div class="row">${icon(item.media_type==="image"?"image":"video")}<span title="${name}">${name}</span>
           ${btn("remove-media","","bin","icon-button",`data-id="${item.id}" aria-label="Delete ${name}"`)}</div></article>`);
      }
      if (items.length === 36) {
        holder.insertAdjacentHTML("beforeend",'<button type="button" class="secondary load-more">Load more</button>');
        holder.lastElementChild.onclick=event=>{
          event.target.disabled=true;
          mediaPage(e,holder,type,album,offset+items.length);
        };
      }
    } catch (err) {
      holder.innerHTML=`<p role="alert">${escape(err.message)}</p><button type="button" class="secondary">Retry</button>`;
      holder.lastElementChild.onclick=()=>mediaPage(e,holder,type,album);
    }
  }
  function render() {
    const previousEvent = current?.id;
    const previousAlbum = $("qrAlbum")?.value;
    [section,selected,tab]=location.hash.slice(1).split("/");
    if (!section) section="overview";
    if (section==="create-event") {history.replaceState(null,"","#overview");section="overview";openEvent();}
    const list = events.filter(active);
    current = list.find(e=>e.id===selected) || (section==="my-events" ? null : list[0]);
    side.querySelectorAll("nav a").forEach(a=>{
      if (a.hash==="#"+(section==="profile"?"settings":section)) a.setAttribute("aria-current","page");
      else a.removeAttribute("aria-current");
    });
    $("account").hidden=true;
    if (section==="settings"||section==="profile") {
      content.innerHTML=title(section==="settings"?"Settings":"My Profile");
      $("account").hidden=false;
    } else if (section==="google-drive") content.innerHTML=drivePanel();
    else if (section==="my-events" && current) content.innerHTML=eventWorkspace(current);
    else if (["guest-qr","albums","uploads"].includes(section)) {
      const labels={"guest-qr":"Guest QR",albums:"Albums",uploads:"Uploads"};
      content.innerHTML=title(labels[section])+(current ? chooser() + (section==="albums"?albums(current):
        section==="uploads"?mediaPanel(current,""):qrSection(current)) : listEmpty());
    } else {
      tab=null;
      content.innerHTML=home();
    }
    if ($("qrResult")) {
      if (previousEvent === current.id && previousAlbum &&
          current.albums.some(a=>a.id===previousAlbum && !a.hidden)) {
        $("qrAlbum").value=previousAlbum;
      }
      showQR(current);
    }
    if ($("mediaList")) mediaPage(current,$("mediaList"),tab==="videos"?"video":tab==="photos"?"image":"");
    if (upload.open && upload.dataset.busy!=="1") syncUpload($("uploadEvent").value,$("uploadAlbum").value);
  }
  function listEmpty() {
    return events.length ? empty("No active events","Restore an archived event or finish setting one up.",link("#my-events","My Events")) : noEvents();
  }
  async function refresh(force=true) {
    const id = ++refreshId;
    const data=await api("/quickevent/dashboard/events");
    if (id!==refreshId) return;
    if (!force && (document.querySelector("dialog[open],.pop[open]") ||
      content.querySelector("input:focus,select:focus,textarea:focus") ||
      JSON.stringify(events)===JSON.stringify(data.events))) return;
    const focused = !force && content.contains(document.activeElement) ? document.activeElement : null;
    const eventId = focused?.closest("[data-event]")?.dataset.event;
    const albumId = focused?.closest("[data-album]")?.dataset.album;
    events=data.events;
    render();
    if (focused) {
      const match = [...content.querySelectorAll("a,button,summary")].find(el =>
        el.tagName===focused.tagName && el.href===focused.href && el.dataset.do===focused.dataset.do &&
        el.dataset.id===focused.dataset.id && el.closest("[data-event]")?.dataset.event===eventId &&
        el.closest("[data-album]")?.dataset.album===albumId);
      (match || $("main")).focus({preventScroll:true});
    }
  }
  function drawer(open) {
    $("navToggle").setAttribute("aria-expanded",String(open));
    $("shade").hidden=!open;
    document.body.classList.toggle("drawer",open);
    $("main").inert=open;
    document.querySelector(".workspace-head").inert=open;
    side.inert=!open && matchMedia("(max-width:960px)").matches;
    if (open) $("hideNav").focus();
  }
  $("navToggle").onclick=()=>drawer(true);
  $("hideNav").onclick=$("shade").onclick=()=>{drawer(false);$("navToggle").focus();};
  matchMedia("(max-width:960px)").addEventListener("change",()=>drawer(false));
  side.addEventListener("click",ev=>{if(ev.target.closest("a"))drawer(false);});
  document.addEventListener("keydown",ev=>{
    if(ev.key==="Escape"&&!document.querySelector("dialog[open]")){
      if(!$("shade").hidden)$("hideNav").click();
      document.querySelectorAll(".pop[open]").forEach(d=>{d.open=false; d.querySelector("summary").focus();});
    }
  });
  window.addEventListener("hashchange",()=>{
    drawer(false);
    for(const d of document.querySelectorAll("dialog[open]")) {
      if(d===upload) d.querySelector("[data-close-dialog]").click();
      else if(!d.querySelector('[aria-busy="true"]')) d.close();
    }
    render();
    $("main").focus({preventScroll:true});
    window.scrollTo(0,0);
  });
  document.addEventListener("error",ev=>{
    const img=ev.target;
    if(!(img instanceof HTMLImageElement))return;
    if(img.src.includes("kind=thumbnail") && Number(img.dataset.retry||0)<3) {
      img.dataset.retry=Number(img.dataset.retry||0)+1;
      setTimeout(()=>{if(img.isConnected) img.src=img.src;},5000);
    } else if(img.classList.contains("cover") && img.closest(".event-card,.banner") && !img.src.endsWith(boot.fallback)){
      img.src=boot.fallback;
    } else if(img.classList.contains("avatar")) {
      const node=document.createElement("span");
      node.className="avatar";node.textContent=boot.initials;img.replaceWith(node);
    } else img.classList.add("missing");
  },true);
  function creationKey() {
    let previous, key;
    return body => {
      const payload = body.toString();
      if (payload !== previous) {
        key = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
        previous = payload;
      }
      body.set("idempotency_key", key);
    };
  }
  let eventKey, resumeId;
  function dialog(name, label, html, submit, danger=false) {
    $("actionTitle").textContent=name;
    $("actionBody").innerHTML=html;
    const button=form.querySelector('[type="submit"]');
    button.className=danger?"danger solid":"primary";
    button.textContent=label;
    button.hidden=!label;
    form.querySelector('[role="alert"]').textContent="";
    form.querySelector("footer [data-dismiss]").textContent=label?"Cancel":"Close";
    action=submit;
    $("actionDialog").showModal();
    $("actionBody").scrollTop=0;
    $("actionBody").querySelector("input:not([type=hidden]),textarea")?.focus();
  }
  function confirmAction(label, text, task) {
    dialog(label,label,`<p>${escape(text)}</p>`,task,true);
  }
  async function saving(ev, task) {
    ev.preventDefault();
    const f=ev.currentTarget;
    if(f.getAttribute("aria-busy")==="true")return;
    const error=f.querySelector('[role="alert"]');
    const submit=f.querySelector('[type="submit"]');
    const labelNode=submit.querySelector("span") || submit;
    const label=labelNode.textContent;
    error.textContent="";
    f.setAttribute("aria-busy","true");
    submit.disabled=true;
    labelNode.textContent="Saving…";
    try {
      const body=new URLSearchParams(new FormData(f));
      const result=await task(body);
      if(result===false)return;
      f.closest("dialog").close();
      if(result)toast(result);
      await refresh();
    } catch(err){
      if(f.closest("dialog").open)error.textContent=err.message;
      else toast(err.message,true);
    } finally {
      f.removeAttribute("aria-busy");
      submit.disabled=false;
      labelNode.textContent=label;
    }
  }
  form.onsubmit=ev=>saving(ev,action);
  for(const d of [$("actionDialog"),$("eventDialog")]){
    d.addEventListener("cancel",ev=>{if(d.querySelector('[aria-busy="true"]'))ev.preventDefault();});
    d.onclick=ev=>{
      if((ev.target.closest("[data-dismiss]")||ev.target===d)&&!d.querySelector('[aria-busy="true"]')) d.close();
    };
  }
  function syncEditor() {
    const matching=editor.elements.ai_search.checked;
    $("facePermission").hidden=!matching;
    editor.elements.face_permission.required=matching;
    editor.elements.face_permission.disabled=!matching;
    if(!matching) editor.elements.face_permission.checked=false;
    const type=editor.elements.event_type.value;
    const couple=["Wedding","Engagement"].includes(type);
    $("couple").hidden=!couple;
    $("couple").querySelectorAll("input").forEach(i=>i.disabled=!couple);
    $("weddingAlbums").hidden=!couple || !!editing;
    editor.elements.default_albums.disabled=$("weddingAlbums").hidden;
    $("privacy").hidden=!!editing;
    editor.elements.end_date.min=editor.elements.start_date.value;
  }
  editor.onchange=syncEditor;
  function openEvent(e, resume=false) {
    eventKey=creationKey();
    if(!drive.connected){location.hash="google-drive";toast("Connect Google Drive to continue.",true);return;}
    resumeId=resume ? e.id : null;
    editing=resume?null:e;
    editor.reset();
    if (!e) {
      for (const field of editor.querySelectorAll("input,textarea,select")) {
        if (field.type==="checkbox") field.checked=false;
        else if (field.tagName==="SELECT") field.selectedIndex=0;
        else if (field.type!=="hidden") field.value="";
      }
    }
    editor.querySelectorAll("details").forEach(el=>el.open=false);
    editor.querySelectorAll("[data-rows]").forEach(el=>el.replaceChildren());
    editor.querySelectorAll("[data-add]").forEach(el=>el.click());
    editor.querySelector('[role="alert"]').textContent="";
    $("eventTitle").textContent=editing?"Edit Event":resume?"Resume event setup":"Create New Event";
    $("eventIntro").textContent=editing?"Update the details shared with your guests.":resume?"Your saved albums will be reused.":"Let's create a space for your beautiful memories.";
    editor.querySelector('[type="submit"]').textContent=editing?"Save Changes":resume?"Resume setup":"Create Event";
    $("albumSetup").hidden=!!e;
    if(e) {
      for(const k of ["name","event_type","location","description","bride_name","groom_name","start_date","end_date","expires_at"]) editor.elements[k].value=e[k]||"";
      for(const k of ["guest_download","ai_search"]) editor.elements[k].checked=!!e[k];
      editor.elements.default_albums.checked=false;
      if(resume)editor.elements.name.readOnly=true;
      editor.elements.privacy.value=e.guest_enabled?"link":"private";
      const details=editor.querySelector(".qe-detail-row").closest("details");
      e.details.forEach((detail,i)=>{
        if(i)details.querySelector("[data-add]").click();
        const row=details.querySelector("[data-rows]").lastElementChild;
        row.querySelector("[name=detail_label]").value=detail.label;
        row.querySelector("[name=detail_value]").value=detail.value;
      });
    }
    editor.elements.name.readOnly=resume;
    syncEditor();
    $("eventDialog").showModal();
    editor.querySelector(".dialog-scroll").scrollTop=0;
  }
  editor.onsubmit=ev=>saving(ev,async data=>{
    const cover=$("eventCover").files[0];
    if(cover && (cover.size>10485760 || !["image/jpeg","image/png","image/webp"].includes(cover.type)))throw Error("Choose a JPG, PNG or WebP cover up to 10 MB.");
    if(!editing) {
      data.set("creation_mode",resumeId ? "resume" : "new");
      if(resumeId)data.set("resume_id",resumeId);
      eventKey(data);
    }
    const result=await api(editing?manage(editing)+"/edit":editor.action,data);
    const id=editing?.id || result.event_id;
    if(cover) {
      try {await api(manage({id})+"/cover",cover,"PUT");}
      catch(err){toast("Event saved. "+err.message+" Retry the cover in Edit Event.",true);}
    }
    void storage();
    if (!editing && id) history.replaceState(null,"",eventPath({id}));
    return editing?"Changes saved.":"Event created.";
  });
  function syncUpload(eventId, albumId) {
    if(upload.dataset.busy==="1")return;
    const candidates=events.filter(e=>active(e)&&e.albums.length);
    const e=candidates.find(e=>e.id===eventId)||candidates[0];
    $("uploadEvent").innerHTML=candidates.map(x=>option(x.id,x.name,e.id)).join("");
    $("uploadAlbum").innerHTML=(e?.albums||[]).map(a=>option(a.id,a.name+(a.hidden?" (hidden)":""),albumId)).join("");
    $("startUpload").disabled=!e||!Number(upload.dataset.count);
  }
  $("uploadEvent").onchange=()=>syncUpload($("uploadEvent").value);
  function newAlbum(e,a) {
    if(!drive.connected){location.hash="google-drive";return;}
    const isEdit=!!a;
    const albumKey=creationKey();
    const controls=`<label>Album name<input name="name" value="${escape(a?.name)}" maxlength="120" required pattern=".*\\S.*"></label>
      ${isEdit ? `<label>Status<select name="status">${["Upcoming","Live","Completed"].map(s=>option(s,s,a.status)).join("")}</select></label>` : ""}
      <label class="check"><input type="checkbox" name="hidden" ${a?.hidden?"checked":""}>Hide from guests</label>`;
    dialog(isEdit?"Edit album":"Create Album",isEdit?"Save Album":"Create Album",controls,async body=>{
      if(!isEdit)albumKey(body);
      await api(isEdit?albumUrl(a)+"/update":manage(e)+"/album",body);
      return isEdit?"Album updated.":"Album created.";
    });
  }
  async function visibility(a, visible) {
    await post(albumUrl(a)+"/update",{name:a.name,status:a.status==="Hidden"?"Upcoming":a.status,hidden:visible?"":"on"});
    await refresh();
    toast(visible?"Album visible to guests with access.":"Album hidden from guests.");
  }
  function openUpload(e,a) {
    if(!drive.connected){location.hash="google-drive";return;}
    if(upload.dataset.busy==="1" || Number(upload.dataset.count)>0) {upload.showModal();return;}
    if(!e?.albums.length) {
      newAlbum(e);
      $("actionBody").insertAdjacentHTML("afterbegin","<p>Create your first album before uploading.</p>");
      return;
    }
    syncUpload(e.id,a?.id);
    $("openUpload").click();
  }
  async function perform(b) {
    const e=find(b.closest("[data-event]")?.dataset.event)||current;
    const a=e?.albums.find(x=>x.id===b.closest("[data-album]")?.dataset.album);
    const key=b.dataset.do;
    switch(key){
      case "create": return openEvent();
      case "edit": return openEvent(e);
      case "resume": return openEvent(e,true);
      case "theme": return $("appearance").click();
      case "storage": return storage();
      case "disconnect":
        return confirmAction("Disconnect Google Drive","Your galleries will pause and photographer links will expire. Your events and files will remain saved.",async()=>{
          const r=await post("/quickevent/google/disconnect");
          boot.warning=!r.revoked;
          await storage();
          return "Drive disconnected.";
        });
      case "upload": return openUpload(e,a);
      case "new-album": return newAlbum(e);
      case "rename": return newAlbum(e,a);
      case "visibility": return visibility(a,!!a.hidden);
      case "cover":
        dialog("Choose a cover photo","",'<div class="media-grid" id="photoPicker"></div>');
        $("photoPicker").onclick=async ev=>{
          const pick=ev.target.closest("[data-choice]");
          if(!pick)return;
          try {
            pick.disabled=true;
            await post(albumUrl(a)+"/cover",{media_id:pick.dataset.choice});
            $("actionDialog").close();
            await refresh();
            toast("Album cover updated.");
          } catch(err){pick.disabled=false;form.querySelector('[role="alert"]').textContent=err.message;}
        };
        return mediaPage(e,$("photoPicker"),"image",a.id);
      case "delete-album":
        return confirmAction("Delete album",`Remove “${a.name}” and its ${a.photos+a.videos} files from this gallery? The original files will stay in Google Drive. This cannot be undone.`,async()=>{
          await post(albumUrl(a)+"/delete",{confirm_delete:a.id});
          return "Album removed. Google Drive files kept.";
        });
      case "delete-event":
        return dialog("Delete Event","Delete Event",`<p>Delete <strong>${escape(e.name)}</strong>, its albums and all guest links from QuickEvent? This cannot be undone.</p>
          <label class="check"><input type="checkbox" name="trash_drive" autocomplete="off" ${drive.connected && e.drive_status==="ready"?"":"disabled"}>Also move the entire event folder and everything inside it to Google Drive Trash</label>
          <p>${!drive.connected?"Reconnect Drive to use this option. ":""}Leave unchecked to keep all Drive files.</p>`,async body=>{
          const trash=body.get("trash_drive")==="on";
          body.set("confirm_delete",e.id);
          await api(e.delete_url,body);
          history.replaceState(null,"","#my-events");
          return trash?"Event removed. Folder moved to Google Drive Trash.":"Event removed. Google Drive files kept.";
        },true);
      case "archive":
        return confirmAction("Archive Event",`Pause “${e.name}” and revoke its photographer links? You can restore the event later.`,async()=>{
          await post(manage(e)+"/archive");
          history.replaceState(null,"","#my-events");
          return "Event archived.";
        });
      case "restore":
        await post(manage(e)+"/restore"); await refresh(); toast("Event restored.");return;
      case "remove-media":
        return confirmAction("Delete file","Permanently delete this file from Google Drive and the gallery? This cannot be undone.",async()=>{
          await post("/quickevent/manage/media/"+b.dataset.id+"/delete");
          void storage();return "File deleted.";
        });
      case "copy":
        try {
          await navigator.clipboard.writeText($("guestLink").value);
          toast("Guest link copied.");
        } catch {
          $("guestLink").select();
          toast("Link selected. Use Copy to copy it.");
        }
        return;
      case "share-link":
        return confirmAction("Create guest link","Anyone with the new link can view visible albums. Previous invitations will expire.",async()=>{
          await post(gallery(e)+"/guests",{enabled:"1",privacy:"link",guest_download:e.guest_download?"on":""});
          return "Guest link ready.";
        });
      case "disable":
        return confirmAction("Disable access","Guests will lose access and photographer invitations will expire.",async()=>{
          await post(gallery(e)+"/guests",{enabled:"0"});return "Guest access disabled.";
        });
      case "rotate":
        return confirmAction("Regenerate guest link","Previous guest links, QR codes, guest sessions and photographer invitations will stop working.",async()=>{
          await post(manage(e)+"/rotate");return "New guest link and QR code ready.";
        });
      case "invite":
        return dialog("Invite a photographer","Create upload link",`<p>Anyone with this temporary link can upload to this event using your storage. Share it only with your photographer.</p>
          <label>Photographer<input name="label" value="Photographer" required></label>
          <label>Valid for (minutes)<input name="lifetime_minutes" type="number" value="60" min="5" max="1440" required></label>`,async body=>{
            const data=await api(manage(e)+"/photographer-token",body);
            $("actionBody").innerHTML=`<label>Temporary upload invitation<input readonly value="${escape(data.invitation_url)}"></label><p>Copy the selected link and share it privately.</p>`;
            form.querySelector('[type="submit"]').hidden=true;
            form.querySelector("footer [data-dismiss]").textContent="Done";
            $("actionBody").querySelector("input").select();
            action=()=>false;
            return false;
          });
    }
  }
  document.addEventListener("click",async ev=>{
    const b=ev.target.closest("[data-do]");
    document.querySelectorAll(".pop[open]").forEach(pop=>{
      if(!pop.contains(ev.target) || ev.target.closest("a,button"))pop.open=false;
    });
    if(ev.target.closest("#skip")) {ev.preventDefault();$("main").focus();return;}
    if(!b || b.disabled)return;
    b.disabled=true;
    try {await perform(b);} catch(err){toast(err.message,true);}
    finally {b.disabled=false;}
  });
  content.addEventListener("change",async ev=>{
    const el=ev.target;
    if(el.id==="pickEvent"){location.hash=section+"/"+el.value;return;}
    if(el.id==="qrAlbum"){showQR(current);return;}
    if(el.type!=="checkbox")return;
    el.disabled=true;
    try {
      if(el.id==="downloads"){
        await post(gallery(current)+"/guests",{permission_only:"1",guest_download:el.checked?"on":""});
        await refresh(); toast("Download permission updated.");
      } else if(el.hasAttribute("data-visible")){
        await visibility(current.albums.find(a=>a.id===el.closest("[data-album]").dataset.album),el.checked);
      }
    } catch(err){el.checked=!el.checked;toast(err.message,true);}
    finally{el.disabled=false;}
  });
  let updateTimer;
  document.addEventListener("qe-upload-complete",()=>{
    clearTimeout(updateTimer);
    updateTimer=setTimeout(()=>{refresh().catch(err=>toast(err.message,true));void storage();},600);
  });
  const checkChanges=()=>{if(!document.hidden)refresh(false).catch(()=>{});};
  setInterval(checkChanges,20000);
  window.addEventListener("focus",checkChanges);
  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden){checkChanges();void storage();}
  });
  drawer(false);
  $("usage").innerHTML=usage();
  render();
  boot.messages.forEach(message=>toast(message));
})();

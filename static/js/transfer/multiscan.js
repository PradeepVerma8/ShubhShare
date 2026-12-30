(() => {
    "use strict";
    const $ = id => document.getElementById("ms" + id);
    const note = text => $("Note").textContent = text;
    const step = Number(document.body.dataset.partBytes);
    const bytes = n => n.toLocaleString() + " bytes";
    const size = n => n>=1048576 ? (n/1048576).toFixed(2)+" MB" :
        n>=1024 ? (n/1024).toFixed(1)+" KB" : n+" B";
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const random = n => crypto.getRandomValues(new Uint8Array(n));
    const token = () => btoa(String.fromCharCode(...random(32))).replaceAll("+","-").replaceAll("/","_").slice(0,43);
    const hex = () => Array.from(random(16), b=>b.toString(16).padStart(2,"0")).join("");
    const errors = {
        expired:"QR Code Expired. This sharing invitation has expired. Please ask the sender to generate a new QR code.",
        full:"Receiver Limit Reached. This sharing session has reached its maximum receiver limit.",
        gone:"Sharing Stopped. Session No Longer Available.", invalid:"Invalid QR Code", locked:"Room Locked",
        paused:"Sharing Paused", rejected:"Your request was declined by the sender.", removed:"Receiver Removed",
        pending:"Waiting for sender approval... Please keep this page open.", incorrect:"Incorrect PIN",
        cooldown:"Too many incorrect attempts. Please try again later.", pin:"Enter the 6-digit PIN.",
        connected:"Already Connected. Wait for the other download to finish or retry in 45 seconds.",
        complete:"Transfer Completed Successfully.", slow:"Too many attempts. Please try again later.",
        busy:"Waiting queue full. Please try again later.", closed:"Invitation lifetime or receiver limit reached.",
        integrity:"File Integrity Check Failed", changed:"Transfer changed. Reconnect to check progress.",
        storage:"Insufficient temporary storage.", denied:"Session unavailable. Reload and try again.",
        offline:"Sender Disconnected. Reconnect when the sender returns.", network:"Network Connection Lost. Reconnecting…", away:"Request timed out. Join again."
    };
    const explain = e => errors[e.message] || "Transfer Failed. Please retry.";
    let room;
    function retention(multi) {
        document.querySelectorAll(".single-retention").forEach(el=>el.hidden=multi);
        document.querySelectorAll(".multi-retention").forEach(el=>el.hidden=!multi);
    }
    async function request(path, body, headers, binary=false) {
        const controller = new AbortController();
        const timeout = setTimeout(()=>controller.abort(), 60000);
        try {
            const response = await fetch("/transfer/multi/"+path, {
                method:"POST", redirect:"error", cache:"no-store", body, signal:controller.signal,
                headers:{"X-Transfer-CSRF":document.body.dataset.transferCsrf, ...headers}
            });
            if (!response.ok) throw Error(response.status === 507 ? "storage" : response.status === 403 ? "denied" : "failed");
            if (binary && response.headers.get("content-type")?.startsWith("application/octet-stream"))
                return await response.arrayBuffer();
            const value = await response.json();
            if (value.error || binary) throw Error(value.error || value.state || "gone");
            return value;
        } catch(e) {
            if (e instanceof TypeError || controller.signal.aborted) throw Error("network");
            throw e;
        } finally { clearTimeout(timeout); }
    }
    const api = (op, data={}) => request("api", JSON.stringify({room,op,...data}),
        {"Content-Type":"application/json"}, op==="chunk");

    window.setupMultiScan = async (selection, clearSelection, previousRoom) => {
        const grid = $("Mode").closest(".dashboard-grid");
        // Only this history entry owns the invitation. A different tab can
        // continue sharing even when this one reloads.
        try {
            const legacy=JSON.parse(sessionStorage.getItem("ms-room")||"null");
            if (performance.getEntriesByType("navigation")[0]?.type==="reload") previousRoom ||= legacy?.room;
            sessionStorage.removeItem("ms-room");
        } catch {}
        if (/^[0-9a-f]{32}$/.test(previousRoom)) {
            try { await api("stop",{room:previousRoom}); }
            catch(e) { if (e.message!=="gone") throw e; }
        }
        history.replaceState({...history.state,multiSender:null},"",location.href);
        const audio = new Audio();
        audio.preload="none";
        audio.src="/static/ms-pop.wav";
        let active, uploading=false, busy=false, next, expires, warned=false, lastSound=0, soundReady=false;
        const seen = new Map();
        try { $("Sound").checked = localStorage.getItem("ms-muted")!=="yes"; } catch {}
        function unlock() {
            if (!$("Sound").checked || soundReady) return;
            audio.muted=true;
            audio.play().then(()=>{audio.pause(); audio.muted=false; soundReady=true;}).catch(()=>{});
        }
        function sound() {
            if (!soundReady || !$("Sound").checked || performance.now()-lastSound<800) return;
            lastSound=performance.now();
            audio.currentTime=0;
            audio.play().catch(()=>{});
        }
        $("Sound").onchange = () => {
            unlock();
            try { localStorage.setItem("ms-muted",$("Sound").checked?"no":"yes"); } catch {}
        };
        $("Mode").addEventListener("click", unlock);
        function mode() {
            const multi = $("Toggle").checked;
            retention(multi);
            grid.classList.toggle("ms-on",multi);
            grid.classList.toggle("ms-running",!!active);
            const zone=document.getElementById("dropzone");
            zone.classList.toggle("ms-frozen",uploading || !!active && !active.cipher);
            zone.classList.toggle("ms-sharing",!!active?.cipher);
            $("Append").hidden=!active?.cipher;
            $("Append").disabled=uploading;
            $("Intro").hidden=!!active;
            if (!multi) note("");
            $("Panel").hidden=$("Audio").hidden=!multi;
            $("Settings").hidden=!multi || !!active;
            $("Live").hidden=!active;
            $("Single").disabled=!!active || busy;
            $("Toggle").disabled=busy;
        }
        $("Single").onchange=$("Toggle").onchange=mode;
        $("Limit").onchange=()=> $("Custom").hidden=$("Limit").value!=="custom";
        $("Protect").onchange=()=> $("PinBox").hidden=!$("Protect").checked;
        $("Random").onclick=()=>{
            let n;
            do { n=crypto.getRandomValues(new Uint32Array(1))[0]; } while(n>=4294000000);
            $("Pin").value=String(n%1000000).padStart(6,"0");
        };
        function link() { return location.origin+"/transfer/multi#"+room+"."+active.invite; }
        function qr() {
            $("Qr").replaceChildren();
            new QRCodeStyling({width:520,height:520,type:"canvas",data:link(),margin:56,
                qrOptions:{errorCorrectionLevel:"M"},dotsOptions:{color:"#19152c"}}).append($("Qr"));
        }
        function tick() {
            if (!active || !expires || !$("Time")) return;
            const left=Math.max(0,Math.ceil((expires-performance.now())/1000));
            $("Time").textContent="Expires in "+[Math.floor(left/60),left%60].map(x=>String(x).padStart(2,"0")).join(":");
            if (!left) $("Qr").hidden=true;
            if (left<=60 && !warned) { warned=true; sound(); }
        }
        setInterval(tick,500);
        const control = name => $("Panel").querySelector('[data-ms="'+name+'"]');
        function render(s) {
            if (s.cleared > (active.cleared || 0)) {
                active.cleared=s.cleared;
                const list=$("SharedFiles");
                for (const item of [...list.children]) {
                    if (Number(item.dataset.upload)<=s.cleared) {
                        active.total-=Number(item.dataset.bytes);
                        item.remove();
                    }
                }
                if (!list.childElementCount) {
                    active.total=0;
                    $("Names").hidden=true;
                    $("FileCount").textContent=$("TotalSize").textContent="";
                    note("Downloads complete. Shared files are no longer available.");
                } else updateSummary();
            }
            expires=performance.now()+(s.expires-s.now)*1000;
            tick();
            const closed=["expired","full"].includes(s.status);
            $("Qr").hidden=closed || !active.invite;
            $("Count").textContent="Receivers: "+s.count+"/"+s.limit;
            $("Status").textContent=errors[s.status] || "Accepting new receivers";
            for (const op of ["locked","paused","open","copy","extend","regenerate","approveAll"]) {
                control(op).hidden= op==="regenerate" ? s.count>=s.limit || s.now>=s.end :
                    closed || op===s.status || (op==="extend" && s.expires+300>s.end) ||
                    (op==="approveAll" && s.status!=="open") || (op==="copy" && !active.invite);
            }
            let connected=0,pending=0,complete=0,failed=0,running=0;
            const list=$("People");
            const ids=new Set(s.people.map(p=>p.id));
            for (const row of $("Panel").querySelectorAll("article[data-id]")) {
                if (!ids.has(row.dataset.id)) row.remove();
            }
            for (const [i,p] of s.people.entries()) {
                const allowed=p.state==="approved", waiting=["pending","queued"].includes(p.state);
                const online=s.now-p.seen<15;
                const key=p.state+(p.failed?"!":"")+(p.publicKey?"?":"");
                if (seen.get(p.id)!==key && (waiting || allowed || p.state==="complete")) sound();
                seen.set(p.id,key);
                if (allowed && online && !p.publicKey) connected++;
                if (waiting) pending++;
                if (p.state==="complete") complete++;
                if (allowed && p.failed) failed++;
                if (allowed && online && p.active && !p.failed) running++;
                let row=$("Panel").querySelector('[data-id="'+p.id+'"]');
                if (!row) {
                    row=$("Person").content.firstElementChild.cloneNode(true);
                    row.dataset.id=p.id;
                }
                const finished=p.state==="complete";
                const target=finished?$("Previous"):list;
                if(row.parentElement!==target) target.append(row);
                row.querySelector("strong").textContent="Receiver "+(i+1)+" · "+p.device;
                const percent=active.total?Math.floor(100*p.bytes/active.total):0;
                row.querySelector("progress").hidden=finished;
                row.querySelector("progress").value=percent;
                row.querySelector("p").textContent=allowed ?
                    (p.failed?"Transfer Failed":!online?"Reconnecting":p.publicKey?"Connecting":p.active?"Downloading":"Connected")+" · "+percent+"%" :
                    p.state==="queued"?"Waiting #"+p.position:finished?"":p.state;
                for (const b of row.querySelectorAll("button")) b.hidden=b.dataset.ms==="approve" ?
                    p.state!=="pending" || s.status!=="open" : b.dataset.ms==="reject" ? !waiting : !allowed && p.state!=="complete";
            }
            $("Stats").textContent=[connected+" connected",pending+" pending",complete+" completed",running+" active",failed+" failed"].join(" · ");
            $("Bulk").hidden=!pending;
            $("Access").hidden=!complete;
            if(!complete) $("Access").open=false;
            return closed && complete===s.count && s.count>0 && $("Close").checked;
        }
        function reset(message) {
            clearTimeout(next);
            const wasSharing=!!active;
            active=null;
            busy=false;
            expires=null;
            seen.clear();
            $("Names").hidden=true;
            $("SharedFiles").replaceChildren();
            $("People").replaceChildren();
            $("Qr").replaceChildren();
            history.replaceState({...history.state,multiSender:null},"",location.href);
            mode();
            if(wasSharing) clearSelection();
            note(message);
        }
        async function run(op="watch",id) {
            if (busy || !active || !$("Panel")) return;
            clearTimeout(next);
            busy=true;
            try {
                const invite=op==="regenerate"?token():undefined;
                const s=await api(op,{id,invite});
                if (s.stopped) return reset("Sharing Stopped");
                if (invite) { active.invite=invite; warned=false; qr(); }
                if (op==="extend") warned=false;
                const done=render(s);
                if (!active.secret) {
                    for (const name of ["regenerate","extend","open","approveAll"]) control(name).hidden=true;
                    if (s.status==="open") await api("locked");
                }
                if (done) note("All transfers complete. This session closes within one minute. Storage cleanup may take longer.");
                if (active.secret) {
                    for (const p of s.people.filter(p=>p.state==="approved" && p.publicKey)) {
                        try {
                            await devicePairing.complete((_,args)=>api("wrap",{...args,publicKey:p.publicKey}),p,room,s.batch,active);
                        } catch { note("Receiver key exchange failed. Retrying…"); }
                    }
                }
                if ($("Note").textContent===errors.network) note("");
            } catch(e) {
                if (e.message==="gone") return reset(errors.gone);
                note(explain(e));
            } finally {
                busy=false;
                if (active) next=setTimeout(()=>run(),1500);
                else if ($("Mode")) mode();
            }
        }
        $("Panel").onclick=async e=>{
            const op=e.target.closest("button")?.dataset.ms;
            if (!op || !active) return;
            if (op==="copy") {
                try { await navigator.clipboard.writeText(link()); note("Link copied."); }
                catch { note("Could not copy. Scan the QR code."); }
                return;
            }
            if (["extend","stop","regenerate"].includes(op) && !confirm(e.target.closest("button").innerText+"?")) return;
            if (uploading) return;
            while (busy && active) await delay(100);
            await run(op,e.target.closest("article")?.dataset.id);
        };
        async function upload(files,total,batch,cipher,number) {
            let uploaded=0;
            for (const [position,file] of files.entries()) {
                let id;
                for(let index=0;index*step<file.size;index++){
                    note("Encrypting and uploading · "+bytes(uploaded)+" / "+bytes(total));
                    const part=new File([file.slice(index*step,(index+1)*step)],file.name,{type:file.type});
                    const sealed=await cipher.seal(part,room,batch,{id,index,length:file.size});
                    id=sealed.id;
                    const form=new FormData();
                    form.append("files",sealed.blob,sealed.part);
                    await request("upload",form,{"X-Upload-Number":number,"X-Transfer-ID":room,"X-Batch-ID":batch,
                        ...(sealed.sealedName?{"X-Encrypted-Name":sealed.sealedName}:{}),
                        "X-File-Index":position,"X-File-Count":files.length,"X-File-Size":file.size,"X-Part-Index":index});
                    uploaded+=part.size;
                }
            }
        }
        function updateSummary() {
            const count=$("SharedFiles").childElementCount;
            $("FileCount").textContent=count+(count===1?" file":" files");
            $("TotalSize").textContent=bytes(active.total);
            $("Names").hidden=false;
        }
        function remember(files) {
            const list=$("SharedFiles");
            const rows=document.createDocumentFragment();
            for(const file of files) {
                const row=$("SharedRow").content.firstElementChild.cloneNode(true);
                row.dataset.upload=active.uploads;
                row.dataset.bytes=file.size;
                row.querySelector("bdi").textContent=file.name;
                row.querySelector("small").textContent=size(file.size);
                rows.append(row);
            }
            list.append(rows);
            updateSummary();
            list.scrollTop=list.scrollHeight;
            mode();
            clearSelection();
        }
        $("Append").onclick=async ()=>{
            if (uploading || !active?.cipher) return;
            const files=selection();
            if (!files.length) return note("Choose Add More Files first.");
            uploading=true;
            mode();
            while (busy && active) await delay(100);
            if (!active) { uploading=false; mode(); return; }
            clearTimeout(next);
            busy=true;
            const total=files.reduce((n,f)=>n+f.size,0);
            const number=active.uploads+1;
            try {
                try {
                    await upload(files,total,active.batch,active.cipher,number);
                } catch (e) {
                    // A lost final response can follow a successful publication.
                    if (e.message==="gone") throw e;
                    const current=await api("watch");
                    if (current.uploads!==number) throw e;
                }
                active.uploads=number;
                active.total+=total;
                remember(files);
                note("Files added. Receivers can use the same QR code.");
            } catch(e) {
                if (e.message==="gone") reset(errors.gone);
                else note(explain(e));
            } finally {
                uploading=busy=false;
                mode();
                if (active) run();
            }
        };
        $("Generate").onclick=async ()=>{
            if (busy || active) return;
            const files=selection();
            if (!files.length) return note("Choose files first.");
            const limit=Number($("Limit").value==="custom"?$("Custom").value:$("Limit").value);
            const pin=$("Protect").checked?$("Pin").value:"";
            if (!Number.isInteger(limit)||limit<2||limit>10) return note("Choose 2 to 10 receivers.");
            if ($("Protect").checked && !/^[0-9]{6}$/.test(pin)) return note(errors.pin);
            const total=files.reduce((n,f)=>n+f.size,0);
            uploading=busy=true;
            mode();
            $("Generate").disabled=true;
            let staged=false;
            try {
                const created=await api("create",{pin,limit,minutes:Number($("Minutes").value),manual:$("Manual").checked,autoClose:$("Close").checked});
                room=created.room;
                history.replaceState({...history.state,multiSender:room},"",location.href);
                staged=true;
                const batch=created.batch, cipher=await SealedFiles.createBatch();
                await upload(files,total,batch,cipher,1);
                const invite=token();
                const s=await api("publish",{invite});
                active={secret:cipher.secret,cipher,batch,invite,total,uploads:1};
                remember(files);
                $("Pin").value="";
                note("Keep this page open. Use Stop before refreshing to end sharing. Cleanup may take longer.");
                warned=false;
                qr();
                render(s);
            } catch(e) {
                if (staged) await api("stop").catch(()=>{});
                reset(explain(e));
            } finally {
                uploading=busy=false;
                $("Generate").disabled=false;
                mode();
                if (active) next=setTimeout(()=>run(),1000);
            }
        };
        mode();
    };

    if (!$("Receiver")) return;
    window.setupMultiReceiver = (fragment, scanned) => {
        if (!$("Receiver").hidden) return;
        retention(true);
        document.getElementById("pairPanel").hidden=true;
        document.getElementById("connection").textContent="MultiScan";
        $("Receiver").hidden=false;
        if(scanned) $("Receiver").scrollIntoView({block:"nearest"});
        let invite;
        [room,invite]=fragment.split(".");
        history.replaceState(null,"","/receive");
        if (!/^[a-f0-9]{32}$/.test(room)) return note(errors.invalid);
        const action=$("Action");
        let pairing, key, state, timer, retry=0, receiving=false;
        function button(label, handler) {
            action.querySelector("span").textContent=label;
            action.hidden=false;
            action.onclick=()=>{
                action.hidden=true;
                handler().catch(problem);
            };
        }
        function problem(e) {
            $("All").hidden=true;
            $("FileInfo").hidden=true;
            note(explain(e));
            if (["gone","invalid","expired","removed","rejected","full","complete"].includes(e.message)) return;
            if (["pin","incorrect","cooldown"].includes(e.message)) $("Pin").hidden=false;
            button("Retry",join);
        }
        async function join() {
            clearTimeout(timer);
            note("Connecting…");
            pairing=await devicePairing.requestAccess(async (_,data)=>{
                const s=await api(invite?"join":"poll",{...data,invite,pin:$("Pin").value});
                if (!s.id) throw Error(s.state);
                if (!invite || s.envelope || s.duplicate) {
                    note("Already Connected. Restoring authorization…");
                    if (!s.online) throw Error("offline");
                    await api("rekey",data);
                }
                return s;
            },room);
            $("Pin").hidden=true;
            $("Pin").value="";
            invite=null;
            await poll();
        }
        async function poll() {
            clearTimeout(timer);
            if (receiving) return;
            try {
                const updated=await api("poll");
                if (receiving) return;
                state=updated;
                retry=0;
                if (state.state==="queued") note("Waiting for an available receiver slot. You are #"+state.position+" in the waiting queue.");
                else if (state.state==="pending") note(state.online?errors.pending:"Sender Disconnected. Waiting for sender…");
                else if (state.state==="complete") {
                    action.hidden=$("All").hidden=$("FileInfo").hidden=true;
                    note(errors.complete);
                    document.getElementById("connection").textContent="Waiting for more files";
                } else if (state.state==="approved") {
                    if (state.waiting) {
                        action.hidden=$("All").hidden=$("FileInfo").hidden=true;
                        note("Connected. Waiting for new files.");
                    } else if (!state.envelope) note(state.online?"Connecting…":"Sender Disconnected. Waiting for sender…");
                    else {
                        key ||= await pairing.open(state.envelope);
                        const file=state.file;
                        file.name=file.sealedName?await SealedFiles.openName(room,{...file,batch:state.batch},key):"download";
                        if (receiving) return;
                        document.getElementById("connection").textContent="Connected";
                        document.getElementById("protection").hidden=false;
                        $("FileInfo").hidden=false;
                        $("Files").textContent=file.name;
                        $("Details").textContent="File "+(state.index+1)+" of "+state.total+" · "+size(file.length);
                        const remaining=state.total-state.index;
                        note(remaining>1?remaining+" files ready · Download All saves one ZIP.":"Ready to download.");
                        button("Download",()=>receive(false));
                        $("All").hidden=remaining<2;
                        $("Remaining").textContent="("+remaining+")";
                        $("All").onclick=()=>receive(true);
                    }
                } else throw Error(state.state);
                timer=setTimeout(poll,2200);
            } catch(e) {
                if (e.message==="network" && retry<5) {
                    note(errors.network);
                    timer=setTimeout(poll,1000*2**retry++);
                } else if(!receiving) { action.hidden=true; problem(e); }
            }
        }
        async function reliable(op,args) {
            for (let n=0;;n++) {
                try { return await api(op,args); }
                catch(e) {
                    if (e.message!=="network" || n>=4) throw e;
                    note(errors.network);
                    await delay(750*2**n);
                }
            }
        }
        const urls=new Set();
        const controller=new AbortController();
        window.addEventListener("pagehide",()=>{
            clearTimeout(timer);
            controller.abort();
            urls.forEach(url=>URL.revokeObjectURL(url));
        },{once:true});
        function save(blob,name,automatic=true) {
            const link=document.createElement("a");
            const url=URL.createObjectURL(blob);
            urls.add(url);
            link.href=url;
            link.download=name;
            link.textContent="Save "+name;
            $("Saves").append(link);
            if (automatic) link.click();
            setTimeout(()=>{
                URL.revokeObjectURL(url);
                urls.delete(url);
                link.remove();
            },60000);
        }
        const lease=hex();
        async function receive(all) {
            if (receiving) return;
            clearTimeout(timer);
            receiving=true;
            action.hidden=$("All").hidden=true;
            const progress=$("Progress"), items=[];
            // Files appended during this download remain available for the next one.
            const end=all?state.total:state.index+1;
            let index=state.index, writer;
            progress.hidden=false;
            try {
                for (;index<end;index++) {
                    if (index!==state.index) state=await reliable("poll",{});
                    const {file,batch}=state, chunks=[];
                    if (!file || state.index!==index) throw Error(state.state==="approved"?"changed":state.state);
                    progress.max=file.length;
                    progress.value=0;
                    $("Details").textContent="File "+(index+1)+" of "+state.total+" · "+size(file.length);
                    if (all) {
                        $("Files").textContent=file.sealedName?await SealedFiles.openName(room,{...file,batch},key):"download";
                    } else if (file.length>32*1024**2 && window.showSaveFilePicker) {
                        const handle=await window.showSaveFilePicker({suggestedName:SealedFiles.safeName(file.name)});
                        writer=await handle.createWritable();
                    }
                    for (let part=0;part<file.parts;part++) {
                        const args={index,part,lease};
                        const payload=await reliable("chunk",args);
                        const opened=await SealedFiles.open(payload,room,{...file,version:1,batch,index:part,size:payload.byteLength},key)
                            .catch(()=>{throw Error("integrity");});
                        if (opened.blob.size!==Math.min(step,file.length-part*step)) throw Error("integrity");
                        if (writer) await writer.write(opened.blob);
                        else chunks.push(opened.blob);
                        progress.value+=opened.blob.size;
                        note(Math.floor(100*progress.value/file.length)+"% · "+size(progress.value)+" / "+size(file.length));
                        if (part+1===file.parts) {
                            if (writer) {
                                await writer.close();
                                writer=null;
                            } else {
                                const blob=new Blob(chunks,{type:"application/octet-stream"});
                                if (!all) save(blob,opened.name);
                                else {
                                    items.push({name:opened.name,blob,row:{controller}});
                                    if (index+1===end) {
                                        note("Preparing ZIP...");
                                        window.assignTransferZipPaths(items);
                                        const archive=await window.buildLargeZip(items);
                                        if (!archive) return;
                                        save(archive,"SHUBH-SHARE.zip");
                                        items.length=0;
                                    }
                                }
                            }
                            args.proof=opened.proof;
                        }
                        const ack=await reliable("ack",args);
                        if (!ack.ok) throw Error(ack.state);
                    }
                }
            } catch(e) {
                if (writer) await writer.abort().catch(()=>{});
                if (controller.signal.aborted) return;
                // Already acknowledged files cannot be fetched again after a partial ZIP.
                for (const item of items) save(item.blob,item.name,false);
                await api("failed",{index,lease}).catch(()=>{});
                note(explain(e)+(items.length?" Save the completed files below.":""));
                button("Reconnect",poll);
                return;
            } finally {
                receiving=false;
                progress.hidden=true;
            }
            await poll();
        }
        api("preview",{invite}).then(info=>{
            $("Pin").hidden=!info.pin;
            if(scanned && !info.pin) return join();
            note(info.known?"Already Connected":info.pin?errors.pin:"Join this MultiScan session to request files.");
            button(info.known?"Reconnect":"Join",join);
        }).catch(problem);
    };
})();

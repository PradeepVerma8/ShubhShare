(() => {
    "use strict";
    const $=id=>document.getElementById(id==="Qr"?"secureQR":"ms"+id);
    const btn=op=>document.querySelector('[data-ms="'+op+'"]');
    const token=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
        .replaceAll("+","-").replaceAll("/","_").slice(0,43);
    const errors={
        gone:"Sharing stopped or expired. Ask for a new invitation.",full:"Receiver Limit Reached",
        expired:"QR Code Expired. This QR code is no longer accepting new receivers.",
        locked:"QR locked",paused:"Joining paused",invalid:"Invitation changed. Scan the new QR.",
        rejected:"Request declined",removed:"Receiver removed",away:"Request timed out. Scan again.",
        slow:"Too many requests. Try again later.",pin:"Enter the 6-digit PIN.",incorrect:"Incorrect PIN.",
        cooldown:"Too many attempts. Wait a minute.",connected:"Another connection is active. Retry in 12 seconds.",
        existing:"Sharing is active in another tab. Stop it there before starting again.",
        closed:"Invitation lifetime or receiver limit reached.",busy:"Waiting queue full.",integrity:"File integrity check failed."
    };
    let room;
    async function api(op,data={}) {
        const response=await fetch("/transfer/live/api",{method:"POST",cache:"no-store",redirect:"error",
            signal:AbortSignal.timeout(12000),headers:{"Content-Type":"application/json",
                "X-Transfer-CSRF":document.body.dataset.transferCsrf},body:JSON.stringify({op,room,...data})});
        if(!response.ok) throw Error("denied");
        const value=await response.json();
        if(value.error) throw Error(value.error);
        return value;
    }
    function audio(){
        let ctx, next=0, muted=false;
        try{muted=localStorage.getItem("ms-muted")==="yes";}catch{}
        const label=()=>btn("sound").querySelector("span").textContent=muted?"Sound OFF":
            ctx?.state==="running"?"Sound ON":"Enable Sound";
        function enable(){
            if(muted) return;
            try{
                ctx ||= new AudioContext();
                ctx.onstatechange=label;
                ctx.resume().then(label).catch(label);
            }catch{label();}
        }
        btn("sound").onclick=()=>{
            muted=!muted && ctx?.state==="running";
            if(!muted) enable();
            else {ctx.close().catch(()=>{}); ctx=null; next=0;}
            try{localStorage.setItem("ms-muted",muted?"yes":"no");}catch{}
            label();
        };
        document.getElementById("browseBtn").addEventListener("click",enable);
        document.getElementById("dropzone").addEventListener("drop",enable);
        label();
        return kind=>{
            if(muted || ctx?.state!=="running") return;
            const tones={connected:[450],success:[880,1320],failed:[330,220],warning:[620],all:[880,1320,880,1320]};
            next=Math.max(next,ctx.currentTime);
            for(const hz of tones[kind]){
                const osc=ctx.createOscillator(), gain=ctx.createGain();
                osc.frequency.value=hz;
                osc.connect(gain).connect(ctx.destination);
                gain.gain.setValueAtTime(0,next);
                gain.gain.linearRampToValueAtTime(.18,next+.012);
                gain.gain.exponentialRampToValueAtTime(.001,next+.14);
                osc.start(next);
                osc.stop(next+.15);
                next+=.16;
            }
            next+=.12;
        };
    }

    window.setupLive=async reset=>{
        const sound=audio(), grid=$("Panel").closest(".dashboard-grid");
        const zone=document.getElementById("dropzone");
        const note=text=>document.getElementById("liveNote").textContent=text;
        const peers=new Map(), rows=new Map(), completed=new Set();
        // Immutable selections share File references. Every peer has its own queue position.
        const batches=new Map();
        const field=id=>document.getElementById(id);
        const size=n=>n>=1048576?(n/1048576).toFixed(2)+" MB":n>=1024?(n/1024).toFixed(1)+" KB":n+" B";
        let featured;
        function meter(row,percent){
            if(batches.get(row.batch)!==files || (featured && featured!==row)) return;
            if(row.el) featured=row;
            field("uploadedCount").textContent=row.count+" / "+files.length;
            field("uploadDetails").hidden=field("progress").hidden=false;
            field("sendingName").textContent=row.label+" · "+row.name;
            field("progress").value=percent;
            field("uploadPercent").textContent=percent+"%";
            field("uploadSpeed").textContent=row.rate?size(row.rate)+"/s":"—";
            field("uploadedSize").textContent=size(row.bytes);
            field("totalUploadSize").textContent=size(row.total);
        }
        let files, invite, deadline, warned, timer, last=0, current, busy=false, finished=false, lastWatch;
        const link=()=>location.origin+"/transfer/live#"+room+"."+invite;
        function qr(){
            $("Qr").replaceChildren();
            if(invite) new QRCodeStyling({width:420,height:420,type:"canvas",data:link(),margin:44,
                qrOptions:{errorCorrectionLevel:"M"},dotsOptions:{color:"#19152c"}}).append($("Qr"));
        }
        function close(id){
            peers.get(id)?.close();
            peers.delete(id);
        }
        function release(){
            for(const id of peers.keys()) close(id);
            batches.clear();
            zone.classList.remove("live-sent");
            field("uploadDetails").hidden=field("progress").hidden=true;
            field("sendingName").textContent="";
            files=null;
            invite=null;
            $("Pin").value="";
            qr();
            reset();
        }
        function stop(message){
            clearTimeout(timer);
            release();
            room=current=null;
            grid.classList.remove("ms-running");
            zone.classList.remove("ms-frozen");
            $("Live").hidden=true;
            document.getElementById("pairCode").textContent="";
            document.getElementById("pairLife").textContent="";
            document.getElementById("renew").hidden=false;
            btn("copy").disabled=document.getElementById("copyCode").disabled=true;
            rows.clear();
            completed.clear();
            $("People").replaceChildren();
            $("Notice").replaceChildren();
            note(message);
        }
        function tick(){
            if(!current) return;
            const left=Math.max(0,Math.ceil((deadline-performance.now())/1000));
            $("Time").textContent="Expires in "+[Math.floor(left/60),left%60].map(n=>String(n).padStart(2,"0")).join(":");
            document.getElementById("pairLife").textContent=$("Time").textContent+" · "+$("Count").textContent;
            if(!left){
                document.getElementById("copyCode").disabled=true;
                document.getElementById("renew").hidden=current.count>=10;
                $("Qr").hidden=true;
                btn("copy").disabled=true;
                $("Status").textContent=errors.expired;
            }else if(left<=30 && !warned && current.status==="open"){
                warned=true;
                sound("warning");
            }
        }
        setInterval(tick,250);
        function progress(row,n,total,name,count){
            row.count=count;
            const elapsed=(performance.now()-row.started)/1000;
            const percent=Math.min(99,Math.floor(n*100/total));
            row.name=name;
            row.bytes=n;
            row.total=total;
            row.rate=elapsed>0?Math.round(Math.max(0,n-row.startBytes)/elapsed):0;
            row.bar.value=percent;
            row.text.textContent=count+"/"+batches.get(row.batch).length+" files · "+name+" · "+(n===total?"Verifying":"Receiving")+" · "+percent+"% · "+size(n)+
                (row.rate?" · "+size(row.rate)+"/s":"")+
                (row.rate && elapsed>1.5 && n<total?" · "+Math.ceil((total-n)/row.rate)+"s left":"");
            meter(row,percent);
        }
        function connect(p,row){
            const batch=p.done+1;
            const selection=batches.get(batch);
            if(!selection || !p.offer || row.attempt===p.attempt) return;
            if(row.batch!==batch){
                Object.assign(row,{batch,bytes:0,sent:0,expected:null,rate:0,name:selection[0].name});
                row.bar.value=0;
            }
            close(p.id);
            row.attempt=p.attempt;
            row.connected=false;
            row.text.textContent="Connecting";
            row.started=performance.now();
            row.startBytes=row.bytes||0;
            const failed=()=>{
                if(row.attempt!==p.attempt || completed.has(p.id)) return;
                if(featured===row) featured=null;
                row.text.textContent="Failed · Retrying. If this continues, use encrypted upload and share the new QR.";
                sound("failed");
            };
            const peer=DirectFiles.peer(failed,current.ice);
            peers.set(p.id,peer);
            const original=room;
            DirectFiles.transmit(peer,selection,room,p.id,p.offer,(...args)=>progress(row,...args),async()=>{
                if(peer.closed || room!==original) return;
                for(let i=0;i<3;i++){
                    try{
                        const s=await api("receipt",{id:p.id,attempt:p.attempt});
                        render(s);
                        return;
                    }catch(e){
                        if(peer.closed || room!==original || completed.has(p.id)) return;
                        if(i===2 || errors[e.message]) throw e;
                    }
                }
            },row).then(sdp=>{
                if(!peer.closed && room===original) return api("answer",{id:p.id,attempt:p.attempt,sdp});
            }).catch(()=>{if(!peer.closed){peer.close(); failed();}});
        }
        function render(s){
            if(s.room!==room || s.now<last) return;
            last=s.now;
            lastWatch=performance.now();
            current=s;
            deadline=performance.now()+(s.expires-s.now)*1000;
            if(s.expires-s.now>30) warned=false;
            const open=s.status==="open", closed=["expired","full"].includes(s.status);
            if(s.token && s.token!==invite){invite=s.token;qr();}
            $("Qr").hidden=!open || !invite;
            document.getElementById("pairCode").textContent=open ? s.code : errors[s.status]||"";
            document.getElementById("copyCode").disabled=!open;
            document.getElementById("renew").hidden=s.status!=="expired";
            document.getElementById("connection").textContent=s.count?s.count+" connected":"Ready";
            $("Count").textContent="Receivers: "+s.count+"/10";
            $("Status").textContent=errors[s.status]||"";
            $("Manual").checked=s.manual;
            btn("copy").disabled=!open || !invite;
            btn("locked").hidden=!open;
            btn("open").hidden=open || closed;
            btn("clear").hidden=!s.protected;
            btn("regenerate").disabled=s.count===10;
            btn("extend").disabled=closed;
            tick();
            let pending=0, connected=0, failed=0;
            for(const [i,p] of s.people.entries()){
                let row=rows.get(p.id);
                if(!row){
                    const el=$("Person").content.firstElementChild.cloneNode(true);
                    el.dataset.receiver=p.id;
                    const label="Device "+String(i+1).padStart(2,"0");
                    el.querySelector("strong").textContent=label;
                    $("People").append(el);
                    row={el,label,text:el.querySelector("p"),bar:el.querySelector("progress")};
                    rows.set(p.id,row);
                }
                if(p.done>(row.done||0)){
                    close(p.id);
                    row.done=p.done;
                    delete row.expected;
                    if(batches.has(p.done)){
                        sound("success");
                        const item=document.createElement("p");
                        item.textContent="File Received Successfully · "+row.label+" · "+
                            batches.get(p.done).map(f=>f.name).join(", ");
                        $("Notice").append(item);
                        if($("Notice").childElementCount>10) $("Notice").firstElementChild.remove();
                        if(row.total && row.batch===p.done) meter(row,100);
                    }
                }
                if(p.state==="complete") completed.add(p.id);
                else completed.delete(p.id);
                const waiting=["pending","queued"].includes(p.state);
                if(waiting) pending++;
                row.el.querySelector(".ms-row").hidden=!waiting;
                row.el.querySelector('[data-ms="approve"]').disabled=p.state!=="pending" || !open || !files;
                row.el.querySelector("details").hidden=!["approved","complete"].includes(p.state);
                if(p.state==="approved" && !s.ready){
                    row.text.textContent="Connected · Waiting for files";
                    if(p.online) connected++;
                }else if(p.state==="approved"){
                    connect(p,row);
                    if(peers.get(p.id)?.channel?.readyState==="open"){
                        connected++;
                        if(!row.connected){row.connected=true; sound("connected");}
                    }
                    if(!p.online) row.text.textContent="Reconnecting";
                    else if(!p.attempt) row.text.textContent=row.batch===p.done+1?"Reconnecting":"Waiting for files";
                    if(row.text.textContent.startsWith("Failed")) failed++;
                }else{
                    close(p.id);
                    delete row.expected;
                    row.text.textContent=p.state==="complete"?"Received Successfully · 100%":
                        waiting?(p.position?"Waiting · "+p.position:"Waiting for Approval"):errors[p.state]||p.state;
                    if(p.state==="complete"){
                        row.bar.value=100;
                        if(p.online) connected++;
                        if(row.name) row.text.textContent+=" · "+row.name;
                    }
                }
            }
            $("Bulk").hidden=!pending;
            btn("approveAll").disabled=!files || !open;
            if(files) field("status").textContent=completed.size===s.count && s.count?
                "Transfer complete. Add more files to send again.":"Keep this tab open until all transfers are complete.";
            else document.getElementById("status").textContent=pending?
                pending+" waiting · Upload Files to approve these receivers.":"Upload after the receiver connects.";
            $("Stats").textContent=connected+" connected · "+pending+" pending · "+failed+" failed · "+completed.size+" of 10 receivers completed.";
            if((closed || s.status==="locked") && s.count && completed.size===s.count){
                if(files && !finished) sound("all");
                finished=true;
                if(s.status==="expired" && files) release();
            }else finished=false;
        }
        async function watch(){
            const id=room;
            try{
                const s=await api("watch");
                if(id!==room) return;
                render(s);
            }catch(e){
                if(id!==room) return;
                if(e.message==="gone"){
                    if(finished){room=null;return;}
                    return stop(errors.gone);
                }
                if(performance.now()-lastWatch>=90000) return stop("Connection lost. Reselect files to start again.");
                note("Reconnecting…");
            }
            if(room) timer=setTimeout(watch,1200);
        }
        function begin(s){
            room=s.room;
            history.replaceState({liveSender:room},"",location.href);
            last=0;
            finished=warned=false;
            grid.classList.add("ms-running");
            $("Live").hidden=false;
            render(s);
            timer=setTimeout(watch,600);
        }
        async function prepare(){
            const s=await api("prepare");
            begin(s);
            note("");
        }
        window.startLive=async selection=>{
            if(busy) return;
            busy=true;
            try{
                if(!room) await prepare();
                const batch=current.batches+1;
                const result=await api("publish",{batch});
                batches.set(batch,selection);
                files=selection;
                featured=null;
                finished=false;
                zone.classList.add("live-sent");
                reset();
                meter({label:"Waiting for receiver",name:selection.map(f=>f.name).join(", "),bytes:0,count:0,
                    total:selection.reduce((sum,f)=>sum+f.size,0),batch},0);
                document.getElementById("status").textContent="Keep this tab open until all transfers are complete.";
                render(result);
                note("");
            }catch(e){note(errors[e.message]||"Could not start sharing. Try again.");}
            finally{busy=false;}
        };
        async function action(op,id){
            if(op==="sound" || busy) return;
            if(op==="stop" && !room) return stop("Sharing stopped.");
            if(!room) return;
            busy=true;
            try{
                if(op==="copy"){
                    await navigator.clipboard.writeText(link());
                    return note("Link copied.");
                }
                const data={id};
                if(op==="regenerate") data.token=token();
                if(op==="manual") data.manual=$("Manual").checked;
                if(op==="settings" || op==="clear"){
                    data.pin=op==="clear"?"":$("Pin").value;
                    if(op==="settings" && !/^[0-9]{6}$/.test(data.pin)) return note(errors.pin);
                    $("Pin").value="";
                    op="settings";
                }
                if(op==="stop" || op==="remove"){
                    if(id) close(id);
                    else release();
                }
                const s=await api(op,data);
                if(s.stopped) return stop("Sharing stopped.");
                if(data.token && !s.token){invite=data.token; qr();}
                render(s);
                note(op==="settings"?(s.protected?"PIN enabled":"PIN removed"):"");
            }catch(e){note(errors[e.message]||"Action failed. Please retry.");}
            finally{busy=false;}
        }
        $("Panel").addEventListener("click",e=>{
            const b=e.target.closest("[data-ms]");
            if(b) action(b.dataset.ms,b.closest("article")?.dataset.receiver);
        });
        $("Manual").onchange=()=>action("manual");
        window.addEventListener("pagehide",()=>{clearTimeout(timer);release();});
        btn("copy").onclick=()=>action("copy");
        document.getElementById("copyCode").onclick=async()=>{
            try{
                await navigator.clipboard.writeText(current.code);
                note("Code copied.");
            }catch{note("Clipboard unavailable. Use the secure QR.");}
        };
        document.getElementById("renew").onclick=()=>{
            if(room) return action("regenerate");
            prepare().catch(()=>note("Could not renew pairing. Try again."));
        };
        if(performance.getEntriesByType("navigation")[0]?.type==="reload" && history.state?.liveSender){
            try { await api("stop",{room:history.state.liveSender}); }
            catch(e){ if(e.message!=="gone") throw e; }
        }
        await prepare();
    };

    if(!$("Receiver")) return;
    let automatic=false;
    const choice=$("Auto");
    choice.checked=false;
    choice.onclick=e=>{
        if(!e.isTrusted) return e.preventDefault();
        automatic=choice.checked;
    };
    window.addEventListener("pageshow",()=>{choice.checked=automatic;});
    const fragment=location.hash.slice(1);
    history.replaceState(null,"",location.pathname);
    const status=text=>$("Note").textContent=text;
    let state={parts:[],offset:0,file:0,bytes:0};
    let batch=0;
    let peer, attempt, timer, ended=false, pairing=false, retries=0, retrying=false, lastPoll=performance.now();
    let recoveryUntil=0, reconnect, interruptedAttempt;
    const recovered=()=>{recoveryUntil=0; retries=0;};
    window.addEventListener("online",()=>reconnect?.());
    const urls=new Set();
    function discardPartial(){
        state.parts=[];
        delete state.proof;
        state.writer?.abort().catch(()=>{});
        state.writer=null;
    }
    function button(text,fn){
        $("Action").hidden=false;
        $("Action").querySelector("span").textContent=text;
        $("Action").onclick=()=>{$("Action").hidden=true;fn();};
    }
    const ui={status,progress(n,total,name){
        recovered();
        $("Progress").hidden=false;
        $("Progress").value=n/total;
        $("Files").textContent=name+" · "+n.toLocaleString()+" / "+total.toLocaleString()+" bytes";
        status("Receiving");
    },pick(name){
        return new Promise((resolve,reject)=>{
            status("Choose where to save "+name);
            button("Save File",()=>window.showSaveFilePicker({suggestedName:name}).then(h=>h.createWritable()).then(resolve,reject));
        });
    },save(blob,name){
        const a=document.getElementById("liveDownload").content.firstElementChild.cloneNode(true);
        a.href=URL.createObjectURL(blob);
        urls.add(a.href);
        a.download=name;
        a.querySelector("span").textContent="Download "+name;
        $("Saves").append(a);
        if(automatic && choice.checked) a.click();
        setTimeout(()=>{
            URL.revokeObjectURL(a.href);
            urls.delete(a.href);
            a.remove();
        },300000);
    }};
    function end(text){
        ended=true;
        automatic=choice.checked=false;
        choice.disabled=true;
        reconnect=null;
        clearTimeout(timer);
        peer?.close();
        peer=null;
        discardPartial();
        $("Action").hidden=true;
        status(text);
    }
    function failure(e){
        if(ended || retrying) return;
        if(state.count && state.file===state.count && peer?.closed && !e){
            clearTimeout(timer);
            timer=setTimeout(()=>poll(),500);
            return;
        }
        peer?.close();
        clearTimeout(timer);
        status(errors[e?.message]||"Connection interrupted. Retry on the same network.");
        retrying=true;
        if(attempt) interruptedAttempt=attempt;
        const retry=()=>{
            if(ended) return;
            clearTimeout(timer);
            if(pairing){timer=setTimeout(retry,200);return;}
            reconnect=null;
            retrying=false;
            peer=null;
            attempt=null;
            poll();
        };
        if(e?.message==="integrity" || e?.message==="connected"){
            timer=setTimeout(()=>end("Recovery timed out. Ask for a new invitation."),120000);
            button("Retry",()=>{recovered();retry();});
            return;
        }
        // A failed signaling request may leave us without an attempt ID.
        // Keep the verified file cursor and retry within the server grace period.
        recoveryUntil ||= performance.now()+120000;
        const remaining=recoveryUntil-performance.now();
        if(remaining<=0) return end("Recovery timed out. Ask for a new invitation.");
        reconnect=retry;
        status("Reconnecting… If this continues, ask the sender to use encrypted upload and scan the new QR.");
        timer=setTimeout(retry,Math.min(remaining,1000*2**Math.min(3,retries++)+Math.random()*300));
    }
    async function poll(join=false){
        if(ended || pairing) return;
        pairing=true;
        try{
            if(interruptedAttempt){
                await api("release",{attempt:interruptedAttempt});
                interruptedAttempt=null;
            }
            const p=await api(join?"join":"poll",join?{token:fragment.slice(33),pin:$("Pin").value}:{attempt});
            if(ended || retrying) return;
            lastPoll=performance.now();
            $("Pin").value="";
            $("Pin").hidden=true;
            if(p.batch!==batch){
                peer?.close();
                peer=attempt=null;
                discardPartial();
                state={parts:[],offset:0,file:0,bytes:0};
                batch=p.batch;
                recovered();
            }
            if(p.state==="complete"){
                status("Received Successfully");
            }else if(p.state==="approved" && !p.ready){
                status("Connected · Waiting for sender");
            }else if(p.state==="approved"){
                if(peer?.closed && state.count && state.file===state.count){
                    await api("release",{attempt});
                    peer=null;
                }
                if(!peer){
                    status(recoveryUntil ? "Retrying direct connection… Ask the sender for an encrypted upload QR if needed." : "Connecting…");
                    attempt=DirectFiles.hex();
                    peer=DirectFiles.peer(failure,p.ice);
                    const sdp=await DirectFiles.receive(peer,room,p.id,state,ui);
                    await api("offer",{attempt,sdp,batch});
                }else if(p.answer && !peer.pc.remoteDescription){
                    await peer.pc.setRemoteDescription({type:"answer",sdp:p.answer});
                }else if(peer.channel?.readyState==="open"){
                    recovered();
                }
            }else if(p.state==="pending" || p.state==="queued"){
                status(p.position?"Queue position "+p.position:"Waiting for sender approval");
            }else return end(errors[p.state]||"Sharing ended.");
            if(!ended && !retrying) timer=setTimeout(()=>poll(),1100+Math.random()*350);
        }catch(e){
            if(!join && !retrying && (e.name==="TimeoutError" || e.name==="TypeError") &&
                performance.now()-lastPoll<60000 && peer?.channel?.readyState==="open"){
                // Signaling loss does not imply a failed authenticated DataChannel.
                timer=setTimeout(()=>poll(),1500);
            }else if(join && !errors[e.message] && retries++<2){
                status("Reconnecting…");
                timer=setTimeout(()=>poll(true),1800);
            }else if(["incorrect","pin"].includes(e.message)){
                $("Pin").hidden=false;
                status(errors[e.message]);
                button("Join",()=>poll(true));
            }else if(errors[e.message] && e.message!=="connected") end(errors[e.message]);
            else failure(e);
        }finally{pairing=false;}
    }
    window.addEventListener("pagehide",()=>{
        if(attempt && !ended) api("release",{attempt}).catch(()=>{});
        end("Disconnected");
        urls.forEach(url=>URL.revokeObjectURL(url));
    });
    if(/^[a-f0-9]{32}\.[a-zA-Z0-9_-]{43}$/.test(fragment)){
        room=fragment.slice(0,32);
        poll(true);
    }else location.replace("/receive");
})();

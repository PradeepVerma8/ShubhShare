// Accept only fixed-format invitations for this origin.
window.setupPairScanner = (accept, signal) => {
    const get = id => document.getElementById(id);
    const video = get("pairVideo");
    const start = get("scanPair");
    const cancel = get("stopPair");
    const note = message => { get("scanPairStatus").textContent = message; };
    let generation = 0, timer;
    function stop() {
        generation++;
        clearTimeout(timer);
        video.srcObject?.getTracks().forEach(track => track.stop());
        video.srcObject = null;
        video.hidden = cancel.hidden = true;
        start.disabled = false;
        note("");
    }
    cancel.onclick = stop;
    document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); }, {signal});
    start.onclick = async () => {
        stop();
        const current = generation;
        start.disabled = true;
        cancel.hidden = false;
        note("Allow the camera or enter the six-digit code below.");
        try {
            const decode = await toolLibrary("jsQR");
            if (generation !== current) return;
            const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}}, audio:false});
            if (current !== generation) return stream.getTracks().forEach(t => t.stop());
            video.srcObject = stream;
            const track = stream.getVideoTracks()[0];
            track?.addEventListener("ended", () => {
                if (current !== generation) return;
                stop();
                note("Camera disconnected. Reopen it or enter the six-digit code below.");
            }, {once:true});
            video.hidden = false;
            await video.play();
            if (current !== generation) return;
            if (track?.readyState !== "live" || !video.videoWidth) throw new Error();
            note("Point your camera at the sender’s QR code.");
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d", {willReadFrequently:true});
            function scan() {
                if (current !== generation) return;
                if (video.readyState >= 2 && video.videoWidth) {
                    const scale = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight));
                    const w = canvas.width = Math.round(video.videoWidth * scale);
                    const h = canvas.height = Math.round(video.videoHeight * scale);
                    ctx.drawImage(video, 0, 0, w, h);
                    const qr = decode(ctx.getImageData(0,0,w,h).data, w, h);
                    if (qr) {
                        stop();
                        const multi = location.origin + (qr.data.startsWith(location.origin + "/transfer/live#") ? "/transfer/live#" : "/transfer/multi#");
                        if (qr.data.startsWith(multi) && /^[a-f0-9]{32}\.[a-zA-Z0-9_-]{43}$/.test(qr.data.slice(multi.length))) {
                            if (multi.endsWith("/transfer/multi#")) return accept("multi."+qr.data.slice(multi.length), true);
                            location.assign(qr.data);
                            return;
                        }
                        const prefix = location.origin + "/receive#";
                        if (!qr.data.startsWith(prefix)) return note("Use a transfer QR from this site or enter the code below.");
                        return accept(qr.data.slice(prefix.length));
                    }
                }
                timer = setTimeout(scan, 180);
            }
            scan();
        } catch {
            if (current !== generation) return;
            stop();
            note("Camera unavailable. Allow camera access or enter the six-digit code below.");
            get("connection-code").focus();
        }
    };
    return stop;
};

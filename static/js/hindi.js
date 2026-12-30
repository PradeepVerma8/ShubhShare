// Loaded on demand. Only translate interface text, never field values or decoded content.
(() => {
    const labels = new Map(Object.entries({
        "Does SHUBH SHARE support dynamic QR codes?":"क्या SHUBH SHARE डायनेमिक QR कोड की सुविधा देता है?",
        "Yes. QuickQR generates standard static codes locally. Their encoded data is fixed, so changing it requires a new code. Sign in to Dynamic QR to edit the destination behind a printed link. Scans depend on the hosted service and may be subject to expiry or visit limits.":"हाँ। QuickQR आपके डिवाइस पर सामान्य स्टैटिक QR कोड बनाता है। इनमें दर्ज जानकारी बदलने के लिए नया कोड बनाना पड़ता है। छपाई के बाद भी लिंक का गंतव्य बदलने के लिए Dynamic QR में साइन इन करें। लिंक खोलने के लिए होस्टिंग सेवा उपलब्ध होनी चाहिए। लिंक की समय सीमा या उसे खोलने की संख्या तय हो सकती है।",
        "Open Dynamic QR":"डायनेमिक QR खोलें",
        "Legal & privacy":"कानूनी जानकारी और गोपनीयता",
        "Organizer Sign In":"आयोजक के रूप में साइन इन करें","Generate new code":"नया कोड बनाएँ",
        "Checking QR code…":"क्यूआर कोड की जाँच हो रही है…","Preparing a pairing code…":"पेयरिंग कोड बन रहा है…",
        "Keep original dimensions":"मूल माप रखें","Allow smaller dimensions":"माप घटाने दें",
        "Crop & Save":"काटें और सेव करें","Merge PDFs":"PDF जोड़ें","Images imported · Camera off":"फ़ोटो आयात हो गईं · कैमरा बंद है",
        "Permitted reveals":"पढ़ने की सीमा","Private dashboard label":"डैशबोर्ड का निजी नाम",
        "Create private code":"निजी कोड बनाएँ","Publish QR":"क्यूआर प्रकाशित करें","Preview":"पूर्वावलोकन",
        "Message or link":"संदेश या लिंक","Public name":"सार्वजनिक नाम","Back to QR tools":"क्यूआर टूल पर लौटें",
        "Home":"होम","All Tools":"सभी टूल","Event":"इवेंट","How It Works":"कैसे काम करता है","About":"परिचय",
        "Guides":"गाइड","Contact":"संपर्क","Organizer login":"आयोजक लॉगिन","Organizer sign-in":"आयोजक लॉगिन",
        "Install app":"ऐप इंस्टॉल करें","Help":"मदद","Help Center":"सहायता केंद्र","Frequently Asked Questions":"आम सवाल",
        "Tools":"टूल","Resources":"संसाधन","Company":"कंपनी","Support":"सहायता","Privacy":"गोपनीयता",
        "Privacy Policy":"गोपनीयता नीति","Terms and Conditions":"नियम और शर्तें","Report abuse":"दुरुपयोग की रिपोर्ट",
        "Search tools":"टूल खोजें","Clear search":"खोज साफ़ करें","Menu":"मेन्यू","Skip to content":"सीधे सामग्री पर जाएँ",
        "Browse tools by category":"श्रेणी से टूल चुनें","File Transfer Tools":"फ़ाइल ट्रांसफ़र",
        "Image Tools":"फ़ोटो के टूल","PDF Tools":"PDF टूल","QR Code Tools":"QR कोड टूल",
        "Document Scanner":"दस्तावेज़ स्कैनर","Passport Photo Tools":"पासपोर्ट फ़ोटो टूल","Event Galleries":"इवेंट गैलरी",
        "Switch to dark theme":"डार्क मोड चुनें","Switch to light theme":"लाइट मोड चुनें",
        "File Transfer":"फ़ाइल ट्रांसफ़र","Send files":"फ़ाइल भेजें","Receive files":"फ़ाइल लें",
        "Choose files":"फ़ाइल चुनें","Browse Files":"फ़ाइल खोजें","Upload Files":"फ़ाइल अपलोड करें",
        "Choose up to 1,000 files":"अधिकतम 1,000 फ़ाइलें चुनें",
        "Drop files here or browse your device":"फ़ाइल यहाँ छोड़ें या डिवाइस से चुनें",
        "Keep this page open while sharing.":"फ़ाइल भेजने तक पेज खुला रखें।",
        "Connect receiver":"दूसरा डिवाइस जोड़ें","Pairing code":"पेयरिंग कोड","Copy Code":"कोड कॉपी करें",
        "Copy Secure Link":"सुरक्षित लिंक कॉपी करें",
        "Share the secure QR or link":"सुरक्षित QR या लिंक साझा करें","Upload once the receiver connects":"डिवाइस जुड़ने पर अपलोड करें",
        "Waiting for receiver…":"दूसरे डिवाइस का इंतज़ार है…","Connecting securely…":"सुरक्षित कनेक्शन बन रहा है…",
        "Not connected":"कनेक्शन नहीं है","Connected":"जुड़ गया","Offline":"ऑफ़लाइन","Connection interrupted":"कनेक्शन टूट गया",
        "Upload after the receiver connects.":"रिसीवर के जुड़ने के बाद अपलोड करें।",
        "Share the QR or one-time code":"QR या एक बार इस्तेमाल होने वाला कोड भेजें",
        "Keep both tabs open":"दोनों टैब खुले रखें",
        "Connecting securely… Keep Send files open on the other device.":"सुरक्षित कनेक्शन बन रहा है। दूसरे डिवाइस पर भेजने वाला टैब खुला रखें।",
        "Keep the original Send files tab open and retry, or reconnect with a fresh code.":"भेजने वाला टैब खुला रखकर फिर कोशिश करें या नए कोड से जुड़ें।",
        "This code was used. Keep both tabs open for more files.":"कोड इस्तेमाल हो चुका है। और फ़ाइलों के लिए दोनों टैब खुले रखें।",
        "Connected · Waiting for sender":"जुड़ गया · भेजने वाले का इंतज़ार है",
        "Large transfer ready. Choose Download to save it on this device.":"बड़ी फ़ाइलें तैयार हैं। इस डिवाइस पर सहेजने के लिए डाउनलोड चुनें।",
        "Retry connection":"फिर से जुड़ें","Retry upload":"फिर अपलोड करें","Cancel transfer":"ट्रांसफ़र रद्द करें",
        "Scan the sender’s QR":"भेजने वाले का QR स्कैन करें","Scan QR code":"QR कोड स्कैन करें",
        "Pair with a code":"कोड से जुड़ें","Connect Device":"डिवाइस जोड़ें","6-digit code":"6 अंकों का कोड",
        "Enter the sender’s six-digit code.":"भेजने वाले का 6 अंकों का कोड डालें।",
        "Invalid or expired connection. Ask for a fresh code or QR.":"कोड अमान्य है या समय समाप्त हो गया। नया कोड या QR माँगें।",
        "Unable to open file names. Reconnect using a fresh code or secure link.":"फ़ाइलों के नाम नहीं खुले। नए कोड या सुरक्षित लिंक से फिर जुड़ें।",
        "Keep both tabs open to share more files. Reload Send files before changing recipients.":"और फ़ाइलें भेजने के लिए दोनों टैब खुले रखें। किसी और को भेजने से पहले भेजने वाला पेज रीलोड करें।",
        "Available Files":"उपलब्ध फ़ाइलें",
        "All files cancelled":"सभी फ़ाइलें रद्द हो गईं","Transfer finished":"ट्रांसफ़र पूरा हुआ",
        "No files pending.":"कोई फ़ाइल बाकी नहीं है।","Cancelling…":"रद्द कर रहे हैं…",
        "Could not confirm cancellation. Check your connection and try × again.":"रद्द करने की पुष्टि नहीं हुई। कनेक्शन जाँचें और फिर से × दबाएँ।",
        "Download All":"सभी डाउनलोड करें","Reconnect":"फिर से जुड़ें","Disconnect":"कनेक्शन हटाएँ","Back to Home":"होम पर जाएँ",
        "Preparing ZIP…":"ZIP बन रही है…","Refresh Files":"फ़ाइलें रीफ़्रेश करें","Save as":"इस नाम से सेव करें",
        "Expire after":"समय सीमा","Browser encryption":"ब्राउज़र में एन्क्रिप्शन","1–30 min file expiry":"फ़ाइल की अवधि 1–30 मिनट",
        "Camera unavailable. Allow camera access or enter the six-digit code below.":"कैमरे की अनुमति दें या नीचे 6 अंकों का कोड डालें।",
        "Open Camera":"कैमरा खोलें","Stop camera":"कैमरा बंद करें","Switch Camera":"कैमरा बदलें","Close Camera":"कैमरा बंद करें",
        "Import Images":"फ़ोटो चुनें","Capture":"फ़ोटो लें","Camera ready":"कैमरा तैयार है","Camera closed.":"कैमरा बंद है।",
        "Camera permission denied. Use the gallery or allow camera access.":"कैमरे की अनुमति दें या गैलरी से फ़ोटो चुनें।",
        "Brightness":"चमक","Contrast":"कॉन्ट्रास्ट","Grayscale":"ग्रे स्केल","Black & White":"काला और सफ़ेद",
        "Page Size":"पेज का आकार","Orientation":"दिशा","Margins":"हाशिया","PDF Quality":"PDF की गुणवत्ता",
        "Generate PDF":"PDF बनाएँ","Download PDF":"PDF डाउनलोड करें","Share PDF":"PDF शेयर करें","PDF Preview":"PDF प्रीव्यू",
        "High Quality":"उच्च गुणवत्ता","Balanced":"संतुलित","Small File Size":"छोटी फ़ाइल","Page added successfully.":"पेज जुड़ गया।",
        "Image Converter":"फ़ोटो कन्वर्टर","Image to PDF":"फ़ोटो से PDF","PDF to Image":"PDF से फ़ोटो",
        "Merge PDF":"PDF जोड़ें","Split PDF":"PDF बाँटें","Compress PDF":"PDF कंप्रेस करें",
        "PDF options":"PDF के विकल्प","Compression":"कंप्रेशन","Saving PDF…":"PDF सेव हो रही है…",
        "Auto · Keep text and links":"ऑटो · टेक्स्ट और लिंक रखें","Strong · Smaller images":"ज़्यादा कंप्रेशन · छोटी फ़ोटो",
        "Optimize PDF structure":"PDF की संरचना सुधारें","Flatten to images · 96 DPI":"पेज को फ़ोटो बनाएँ · 96 DPI",
        "Flatten to images · 150 DPI":"पेज को फ़ोटो बनाएँ · 150 DPI",
        "Auto compresses photos while keeping text and links. Photos may lose some detail.":"ऑटो में टेक्स्ट और लिंक बने रहते हैं। फ़ोटो की बारीकियाँ थोड़ी कम हो सकती हैं।",
        "Strong reduces image resolution and quality further. Text and links stay intact.":"ज़्यादा कंप्रेशन से फ़ोटो का रिज़ॉल्यूशन और गुणवत्ता घटती है। टेक्स्ट और लिंक बने रहते हैं।",
        "Optimize the PDF without changing image quality. Already compressed files may stay the same size.":"फ़ोटो की गुणवत्ता बदले बिना PDF छोटी करें। पहले से कंप्रेस की गई फ़ाइल का साइज़ वही रह सकता है।",
        "Turn each page into a 96 DPI image for reading on screen.":"स्क्रीन पर पढ़ने के लिए हर पेज की 96 DPI की फ़ोटो बनाएँ।",
        "Turn each page into a 150 DPI image for more detail.":"ज़्यादा बारीकियों के लिए हर पेज की 150 DPI की फ़ोटो बनाएँ।",
        "Use an unsigned PDF and keep the original. Flattening removes searchable text, forms and links.":"बिना डिजिटल हस्ताक्षर वाली PDF चुनें और मूल फ़ाइल रखें। पेज को फ़ोटो बनाने से टेक्स्ट खोजने की सुविधा, फ़ॉर्म और लिंक हट जाते हैं।",
        "Compress Image":"फ़ोटो कंप्रेस करें","Resize Image":"आकार बदलें","Crop Image":"फ़ोटो काटें",
        "Rotate Image":"फ़ोटो घुमाएँ","Bulk Convert":"एक साथ बदलें","Choose a conversion":"फ़ॉर्मैट चुनें",
        "Create PDF":"PDF बनाएँ","Convert to Images":"फ़ोटो में बदलें","Convert All":"सभी बदलें",
        "Add your files and choose settings":"फ़ाइल जोड़ें और सेटिंग चुनें","Convert and download the result":"बदलें और डाउनलोड करें",
        "Convert Now":"अभी बदलें","Convert Again":"दोबारा बदलें","Choose Files":"फ़ाइलें चुनें","Select Files":"फ़ाइल चुनें",
        "Output format":"आउटपुट फ़ॉर्मैट","Quality":"गुणवत्ता","Output filename":"फ़ाइल का नाम","Width":"चौड़ाई","Height":"ऊँचाई",
        "Move up":"ऊपर करें","Move down":"नीचे करें","Maintain aspect ratio":"अनुपात बनाए रखें","Resize mode":"आकार की इकाई",
        "Target size":"लक्षित साइज़","Preset":"तय आकार","Fit option":"फ़िट करने का तरीका","Percentage":"प्रतिशत",
        "Width (px)":"चौड़ाई (px)","Height (px)":"ऊँचाई (px)","Percentage (%)":"प्रतिशत (%)","Preset dimensions":"तय माप",
        "Contain":"पूरी फ़ोटो दिखाएँ","Cover":"फ़्रेम भरें","Stretch":"खींचकर फ़िट करें",
        "Download":"डाउनलोड करें","Download ZIP":"ZIP डाउनलोड करें","Clear":"साफ़ करें","Reset":"रीसेट","Remove":"हटाएँ",
        "Clear All":"सभी हटाएँ","Cancel":"रद्द करें","Close":"बंद करें","Preview":"प्रीव्यू","Optional":"वैकल्पिक",
        "Processing...":"काम जारी है…","Conversion complete.":"कन्वर्ज़न पूरा हुआ।","Conversion successful.":"फ़ाइल तैयार है।",
        "PDF ready.":"PDF तैयार है।","Choose at least two PDFs.":"कम से कम दो PDF चुनें।",
        "Choose readable PDF documents.":"खुलने योग्य PDF चुनें।","Choose an unlocked, readable PDF.":"बिना पासवर्ड वाली PDF चुनें।",
        "Generate QR":"QR बनाएँ","Scan QR":"QR स्कैन करें","Bulk QR":"कई QR","Generate QR Code":"QR कोड बनाएँ",
        "Test QR Code":"QR जाँचें","Website URL":"वेबसाइट का लिंक","Text":"टेक्स्ट","Email":"ईमेल","Phone":"फ़ोन",
        "Location":"स्थान","Social Media":"सोशल मीडिया","First name":"नाम","Last name":"उपनाम","Phone number":"फ़ोन नंबर",
        "Payee name":"प्राप्तकर्ता का नाम","Amount":"राशि","Network name (SSID)":"नेटवर्क का नाम (SSID)","Password":"पासवर्ड",
        "Email address":"ईमेल पता","Subject":"विषय","Message":"संदेश","Country code":"देश का कोड","Address":"पता",
        "QR code generated":"QR कोड तैयार है","QR decoding test passed.":"QR कोड की जाँच सफल रही।",
        "Enter a website URL.":"वेबसाइट का लिंक डालें।","Enter text.":"टेक्स्ट डालें।","Enter a valid web address.":"सही वेब पता डालें।",
        "Enter an HTTP or HTTPS web address.":"HTTP या HTTPS लिंक डालें।","Enter a Wi-Fi network name.":"वाई-फ़ाई का नाम डालें।",
        "Enter the Wi-Fi password.":"वाई-फ़ाई पासवर्ड डालें।","Enter a valid phone number.":"सही फ़ोन नंबर डालें।",
        "Enter a valid mobile number.":"सही मोबाइल नंबर डालें।","Enter a valid email address.":"सही ईमेल पता डालें।",
        "Enter at least a contact name.":"संपर्क का नाम डालें।","Enter both coordinates.":"अक्षांश और देशांतर दोनों डालें।",
        "Enter a valid UPI ID.":"सही UPI ID डालें।","Enter the payee name.":"प्राप्तकर्ता का नाम डालें।",
        "Enter a valid payment amount.":"सही राशि डालें।","Enter a username or profile URL.":"यूज़रनेम या प्रोफ़ाइल लिंक डालें।",
        "Enter at least one value.":"कम से कम एक प्रविष्टि डालें।","Low contrast may make the QR code difficult to scan.":"कम कॉन्ट्रास्ट से QR पढ़ना मुश्किल हो सकता है।",
        "Passport Photo Maker":"पासपोर्ट फ़ोटो बनाएँ","Background Remover":"बैकग्राउंड हटाएँ","Photo Editor":"फ़ोटो एडिटर",
        "Photo Resizer":"आकार बदलें","Photo Compressor":"फ़ोटो कंप्रेस करें","Print Sheet":"प्रिंट शीट",
        "Millimeters":"मिलीमीटर","Centimeters":"सेंटीमीटर","Inches":"इंच","Pixels":"पिक्सेल","Custom":"अपना आकार",
        "Enter valid photo dimensions and resolution.":"फ़ोटो का सही आकार और रिज़ॉल्यूशन डालें।",
        "Guest instructions":"मेहमानों के लिए जानकारी","Continue with Google":"Google से लॉगिन करें","My dashboard":"मेरा डैशबोर्ड",
        "My events":"मेरे इवेंट","Host your event":"अपना इवेंट बनाएँ","Joining as a guest?":"मेहमान हैं?",
        "Sign in":"लॉगिन करें","Logout":"लॉगआउट","Create Event":"इवेंट बनाएँ","Create Album":"एल्बम बनाएँ",
        "Event name":"इवेंट का नाम","Album name":"एल्बम का नाम","Enter PIN":"पिन डालें","Name":"नाम","Your name":"आपका नाम",
        "Your email":"आपका ईमेल","Send message":"संदेश भेजें","Contact Us":"संपर्क करें"
    }).map(([key,value])=>[key.toLowerCase(),value]));
    const saved = new WeakMap();
    const excluded = "script,style,code,pre,textarea,svg,[contenteditable],#qs-language,#scanResultBody,#bulkResults,#selected,.file-name,.selected-file-name,[translate=no]";
    let observer;
    function change(node, key, value, set, hi) {
        if (!value || !value.trim()) return;
        const record = saved.get(node) || {};
        const previous = record[key];
        if (!hi) {
            if (previous && previous.translation === value) set(previous.original);
            return;
        }
        if (previous?.translation === value) return;
        const text = value.trim();
        const count = /^Download All (\(\d+\))$/.exec(text);
        const original = /^This setting couldn't reduce the file size\. Keep your original \(([^)]+)\)\.( Try Strong if your PDF contains photos\.)?$/.exec(text);
        const photo = /^Optimizing image (\d+)…$/.exec(text);
        const cancelled = /^(?:(\d+) downloads? acknowledged · )?(\d+) cancelled(?: · (\d+) pending)?( · Ready to download)?$/.exec(text);
        const cancelFile = key === "aria-label" && /^Cancel (.+) for everyone$/.exec(text);
        const generated = /^Generated (\d+) QR codes?\.$/.exec(text);
        const translated = (key === "text" && node.parentElement?.dataset.hi) ||
            (generated && generated[1] + " क्यूआर कोड बनाए गए।") ||
            (original && "इस सेटिंग से साइज़ कम नहीं हुआ। मूल फ़ाइल (" + original[1] + ") रखें।" +
                (original[2] ? " PDF में फ़ोटो हैं तो ज़्यादा कंप्रेशन आज़माएँ।" : "")) ||
            (photo && "फ़ोटो " + photo[1] + " कंप्रेस हो रही है…") ||
            (cancelFile && cancelFile[1] + " का ट्रांसफ़र सभी के लिए रद्द करें") ||
            (cancelled && [cancelled[1] && cancelled[1] + " डाउनलोड की पुष्टि हुई", cancelled[2] + " रद्द",
                cancelled[3] && cancelled[3] + " बाकी", cancelled[4] && "डाउनलोड के लिए तैयार"].filter(Boolean).join(" · ")) ||
            (count ? labels.get("download all") + " " + count[1] : labels.get(text.toLowerCase()));
        if (!translated) return;
        const translation = value.replace(text, () => translated);
        record[key] = {original:value,translation};
        saved.set(node,record);
        set(translation);
    }
    function translate(root,hi) {
        if (!root.isConnected) return;
        if (root.nodeType === 3) {
            const parent = root.parentElement;
            if (parent && !parent.closest(excluded) && parent.matches(
                "[data-hi],button,a,summary,label,option,h1,h2,h3,h4,span,.toast,.field-warning,[role=status],[role=alert],.btn,.timer,#conversionProgress,#cameraStatus,#pdfStatus,#bulkProgress,#testResult," +
                "#pdfHint,#pdfCompressNotice,.secure-transfer #pairLife,.secure-transfer .notice,.secure-transfer #unlock p"
            )) change(root,"text",root.data,v=>root.data=v,hi);
            return;
        }
        if (root.nodeType !== 1 || root.matches(excluded)) return;
        for (const attr of ["placeholder","aria-label"]) {
            change(root,attr,root.getAttribute(attr),v=>root.setAttribute(attr,v),hi);
        }
        for (const child of root.childNodes) translate(child,hi);
    }
    window.qsTranslate = hi => {
        observer?.disconnect();
        document.documentElement.lang = hi ? "hi" : "en";
        translate(document.body,hi);
        if (hi) {
            observer = new MutationObserver(changes => {
                for (const change of changes) {
                    for (const node of change.addedNodes) translate(node,true);
                    if (change.type === "attributes") translate(change.target,true);
                }
            });
            observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["aria-label","placeholder"]});
        }
    };
})();

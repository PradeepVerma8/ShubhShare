"""Shared card labels and search aliases joined to registered working routes."""
from .qr_tools import EXTRA
from .seo_config import SEO_TOOL_PAGES
from .transfer import TRANSFER_LIMIT_MB

# key, icon, search groups, route, English and Hindi labels, descriptions, aliases, popular
_CARDS = (
    ('scan', 'scan', 'documents', '/scanner',
     'Scan to PDF', 'स्कैन करके PDF बनाएँ', 'Use your camera or gallery', 'कैमरे या गैलरी से स्कैन करें',
     'QuickScan|scanner|scan|document|camera|image scanner|document PDF|document scanner|scan documents|camera scanner|OCR|extract text|images to single PDF|दस्तावेज़ स्कैन|कैमरा|टेक्स्ट निकालें', True),
    ('convert', 'convert', 'utilities documents', '/converter',
     'Convert files', 'फ़ाइल कन्वर्ट करें', 'Convert or compress images', 'फ़ोटो बदलें या कंप्रेस करें',
     'QuickConvert|PDF|file converter|convert PDF|image conversion|formats|फ़ाइल बदलें|कन्वर्टर', True),
    ('qr', 'qr', 'utilities', '/qr-generator',
     'Create QR code', 'QR कोड बनाएँ', 'Links, UPI or WhatsApp', 'लिंक, UPI या WhatsApp के लिए',
     'QuickQR|QR|QR code|QR generator|QR code generator|generate QR|QR maker|QR जनरेटर', True),
    ('qr-scan', 'qr-scan', 'utilities', '/qr-generator?tab=scan',
     'Scan QR code', 'QR कोड स्कैन करें', 'Use your camera or a photo', 'कैमरे या फ़ोटो से स्कैन करें',
     'scan QR|QR scanner|QR code scanner|read QR|QR reader|QR पढ़ें', False),
    ('photo', 'photo', 'photography', '/passport',
     'Passport photos', 'पासपोर्ट फ़ोटो', 'Crop a photo or print a sheet', 'फ़ोटो काटें या शीट प्रिंट करें',
     'QuickPassport|passport|photo|passport size|exam photo|passport size photo maker|passport photo|ID picture|portrait|पासपोर्ट साइज फोटो', True),
    ('wedding', 'gallery', 'events photography', '/quickevent',
     'Event photos', 'इवेंट की फ़ोटो', 'Create or join an album', 'एल्बम बनाएँ या उससे जुड़ें',
     'QuickEvent|guest|event|photos|invitation|photography|event galleries|wedding|party birthday new year|album|gallery|videos|guest PIN|Google Drive|शादी|गैलरी|वीडियो', True),
    ('transfer', 'plane', 'sharing', '/send',
     'Send files', 'फ़ाइल भेजें', 'Encrypted file sharing', 'एक बार में अधिकतम 1,000 फ़ाइलें',
     'send|transfer|share|mobile transfer|laptop transfer|send file|share files|file transfer|file sharing|upload|QR code file transfer|mobile to laptop file transfer|laptop to mobile file transfer|phone to laptop|laptop to phone|भेजें|फ़ाइल ट्रांसफर|फ़ाइल शेयर|अपलोड', True),
    ('receive', 'download', 'sharing', '/receive',
     'Receive files', 'फ़ाइल लें', 'Connect to the sender', 'भेजने वाले से जुड़ें',
     'receive|receive file|download|6 digit code|pair devices|फ़ाइल प्राप्त करें|प्राप्त करें|फाइल लेना|डाउनलोड|6 अंकों का कोड', False),
    ('qr-upi', 'qr', 'utilities', '/qr-generator?type=upi',
     'UPI QR code', 'UPI QR कोड', 'Create a payment QR', 'भुगतान का QR बनाएँ',
     'upi|UPI QR|upi QR code generator|payment|payment QR|payment QR code|pay|UPI ID|UPI payment|UPI payment QR|UPI QR generator|BHIM|phonepe|gpay|Google Pay|भुगतान|भुगतान QR|पेमेंट', False),
    ('qr-whatsapp', 'qr', 'utilities', '/qr-generator?type=whatsapp',
     'WhatsApp QR code', 'WhatsApp QR कोड', 'Start a chat', 'चैट शुरू करें',
     'whatsapp|WhatsApp QR|whatsapp QR code generator|wa.me|whats app|व्हाट्सऐप|वाट्सएप|व्हाट्सएप', False),
    ('qr-wifi', 'qr', 'utilities', '/qr-generator?type=wifi',
     'Wi-Fi QR code', 'वाई-फ़ाई QR कोड', 'Join a wireless network', 'वाई-फ़ाई से जुड़ें',
     'wifi|Wi-Fi QR|wifi QR code generator|wifi|network password|वाईफाई', False),
    ('qr-url', 'qr', 'utilities', '/qr-generator?type=url',
     'URL QR code', 'लिंक QR कोड', 'Open a web link', 'वेबसाइट खोलें',
     'url|URL QR|url QR code generator|link QR|website|web address', False),
    ('qr-text', 'qr', 'utilities', '/qr-generator?type=text',
     'Text QR code', 'टेक्स्ट QR कोड', 'Share a message', 'संदेश साझा करें',
     'text|Text QR|text QR code generator|plain text|संदेश', False),
    ('qr-email', 'qr', 'utilities', '/qr-generator?type=email',
     'Email QR code', 'ईमेल QR कोड', 'Compose an email', 'ईमेल लिखें',
     'email|Email QR|email QR code generator|e-mail', False),
    ('qr-contact', 'qr', 'utilities', '/qr-generator?type=contact',
     'Contact QR code', 'संपर्क QR कोड', 'Save a contact', 'संपर्क सहेजें',
     'contact|Contact QR|contact QR code generator|vCard|business card', False),
    ('qr-location', 'qr', 'utilities', '/qr-generator?type=location',
     'Location QR code', 'लोकेशन QR कोड', 'Share a map location', 'नक्शे पर जगह साझा करें',
     'location|Location QR|location QR code generator|maps|पता', False),
    ('qr-phone', 'qr', 'utilities', '/qr-generator?type=phone',
     'Phone QR code', 'फ़ोन QR कोड', 'Dial a number', 'नंबर डायल करें',
     'phone|Phone QR|phone QR code generator|call|telephone', False),
    ('qr-sms', 'qr', 'utilities', '/qr-generator?type=sms',
     'SMS QR code', 'SMS QR कोड', 'Send a text message', 'SMS भेजें',
     'sms|SMS QR|sms QR code generator|mobile message', False),
    ('qr-social', 'qr', 'utilities', '/qr-generator?type=social',
     'Social media QR code', 'सोशल मीडिया QR कोड', 'Share a social profile', 'अपनी प्रोफ़ाइल साझा करें',
     'social|Social media QR|social QR code generator|social links', False),
    ('qr-quickshare', 'qr', 'utilities', '/qr-generator?type=quickshare',
     'File transfer QR code', 'फ़ाइल ट्रांसफ़र QR कोड', 'Share a transfer link', 'ट्रांसफ़र लिंक साझा करें',
     'quickshare|File transfer QR|quickshare QR code generator|quickshare QR', False),
    ('bulk-qr', 'qr', 'utilities', '/qr-generator?tab=bulk',
     'Bulk QR codes', 'एक साथ कई QR कोड', 'Create multiple codes', 'कई कोड बनाएँ',
     'bulk QR|bulk QR code generator|कई क्यूआर', False),
    ('image-converter', 'convert', 'utilities documents', '/image-converter',
     'Image converter', 'फ़ोटो कन्वर्टर', 'Change image formats', 'फ़ोटो का फ़ॉर्मैट बदलें',
     'jpg|png|webp|convert image|convert photo|JPG PNG WebP|jpg to jpeg|jpeg to jpg|jpg jpeg', False),
    ('image-resizer', 'convert', 'utilities documents', '/image-resizer',
     'Image resizer', 'फ़ोटो का आकार बदलें', 'Change width and height', 'लंबाई और चौड़ाई बदलें',
     'resize|resize image|resize photo|photo resizer|dimensions|pixels|रिसाइज़|फ़ोटो का साइज़ बदलें', False),
    ('image-compressor', 'convert', 'utilities documents', '/image-compressor',
     'Image compressor', 'फ़ोटो कंप्रेस करें', 'Reduce image size', 'फ़ोटो का साइज़ घटाएँ',
     'compress|compress image|compress photo|reduce image size|photo compressor|image compression|reduce photo size|shrink|KB|फोटो छोटा करें|साइज कम करें|फ़ोटो का साइज़ कम करें', False),
    ('image-cropper', 'convert', 'utilities documents', '/image-cropper',
     'Image cropper', 'फ़ोटो काटें', 'Crop a photo', 'ज़रूरी हिस्सा रखें',
     'crop image|crop photo|क्रॉप', False),
    ('image-rotator', 'convert', 'utilities documents', '/image-rotator',
     'Image rotator', 'फ़ोटो घुमाएँ', 'Rotate a photo', 'फ़ोटो की दिशा बदलें',
     'rotate image|rotate photo|रोटेट', False),
    ('bulk-image-converter', 'convert', 'utilities documents', '/bulk-image-converter',
     'Bulk image converter', 'कई फ़ोटो कन्वर्ट करें', 'Convert images together', 'एक साथ फ़ॉर्मैट बदलें',
     'batch convert|bulk convert', False),
    ('jpg_to_png', 'convert', 'utilities documents', '/jpg-to-png',
     'JPG to PNG', 'JPG से PNG', 'Convert to PNG', 'PNG में बदलें',
     '', False),
    ('png_to_jpg', 'convert', 'utilities documents', '/png-to-jpg',
     'PNG to JPG', 'PNG से JPG', 'Convert to JPG', 'JPG में बदलें',
     '', False),
    ('jpg_to_webp', 'convert', 'utilities documents', '/jpg-to-webp',
     'JPG to WebP', 'JPG से WebP', 'Convert to WebP', 'WebP में बदलें',
     '', False),
    ('png_to_webp', 'convert', 'utilities documents', '/png-to-webp',
     'PNG to WebP', 'PNG से WebP', 'Convert to WebP', 'WebP में बदलें',
     '', False),
    ('webp_to_jpg', 'convert', 'utilities documents', '/webp-to-jpg',
     'WebP to JPG', 'WebP से JPG', 'Convert to JPG', 'JPG में बदलें',
     '', False),
    ('webp_to_png', 'convert', 'utilities documents', '/webp-to-png',
     'WebP to PNG', 'WebP से PNG', 'Convert to PNG', 'PNG में बदलें',
     '', False),
    ('jpg_to_pdf', 'convert', 'utilities documents', '/jpg-to-pdf',
     'JPG to PDF', 'JPG से PDF', 'Convert to PDF', 'PDF में बदलें',
     'image to PDF|photo to PDF|images to PDF|फ़ोटो की PDF बनाएँ', False),
    ('png_to_pdf', 'convert', 'utilities documents', '/png-to-pdf',
     'PNG to PDF', 'PNG से PDF', 'Convert to PDF', 'PDF में बदलें',
     '', False),
    ('pdf_to_jpg', 'convert', 'utilities documents', '/pdf-to-jpg',
     'PDF to JPG', 'PDF से JPG', 'Convert to JPG', 'JPG में बदलें',
     'PDF to image|PDF to photo|PDF to images', False),
    ('pdf_to_png', 'convert', 'utilities documents', '/pdf-to-png',
     'PDF to PNG', 'PDF से PNG', 'Convert to PNG', 'PNG में बदलें',
     '', False),
    ('8-passport-size-photos', 'photo', 'photography', '/8-passport-size-photos',
     '8 passport photos', '8 पासपोर्ट फ़ोटो', 'Arrange eight copies', 'आठ कॉपी एक साथ लगाएँ',
     '8 passport size photos', False),
    ('remove-image-background', 'photo', 'photography', '/remove-image-background',
     'Remove image background', 'फ़ोटो का बैकग्राउंड हटाएँ', 'Isolate a portrait', 'फ़ोटो से पृष्ठभूमि हटाएँ',
     'background remover|remove background|बैकग्राउंड हटाएं', False),
    ('passport-photo-background-changer', 'photo', 'photography', '/passport-photo-background-changer',
     'Passport background', 'पासपोर्ट फ़ोटो का बैकग्राउंड', 'Change the background', 'बैकग्राउंड बदलें',
     'passport photo background changer', False),
    ('passport-photo-resizer', 'photo', 'photography', '/passport-photo-resizer',
     'Passport photo resizer', 'पासपोर्ट फ़ोटो का आकार', 'Resize an ID photo', 'पहचान पत्र की फ़ोटो बदलें',
     'resize passport photo', False),
    ('passport-photo-editor', 'photo', 'photography', '/passport-photo-editor',
     'Passport photo editor', 'पासपोर्ट फ़ोटो एडिटर', 'Edit a portrait', 'फ़ोटो एडिट करें',
     'photo editor|edit photo', False),
    ('passport-photo-compressor', 'photo', 'photography', '/passport-photo-compressor',
     'Passport photo compressor', 'पासपोर्ट फ़ोटो कंप्रेस करें', 'Choose a target file size', 'फ़ाइल का साइज़ चुनें',
     'compress passport photo', False),
    ('passport-photo-print-sheet', 'photo', 'photography', '/passport-photo-print-sheet',
     'Passport print sheet', 'पासपोर्ट प्रिंट शीट', 'Lay out photos for printing', 'प्रिंट के लिए फ़ोटो लगाएँ',
     'passport photo print sheet|print sheet', False),
    ('pdf-merge', 'convert', 'utilities documents', '/merge-pdf',
     'Merge PDF', 'PDF जोड़ें', 'Process PDFs on your device', 'अपने डिवाइस पर PDF बदलें',
     'combine PDF|join PDF', False),
    ('pdf-split', 'convert', 'utilities documents', '/split-pdf',
     'Split PDF', 'PDF बाँटें', 'Process PDFs on your device', 'अपने डिवाइस पर PDF बदलें',
     'extract pages|separate PDF', False),
    ('pdf-compress', 'convert', 'utilities documents', '/compress-pdf',
     'Compress PDF', 'PDF कंप्रेस करें', 'Process PDFs on your device', 'अपने डिवाइस पर PDF बदलें',
     'reduce PDF size|shrink PDF', False),
)
_CARDS += (
    ("image-to-pdf", "file", "documents", "/image-to-pdf", "Image to PDF", "फोटो से PDF",
     "Combine images into a PDF", "फोटो को PDF में जोड़ें", "images to pdf|photo to pdf", False),
    ("pdf-to-image", "image", "documents", "/pdf-to-image", "PDF to Image", "PDF से फोटो",
     "Save pages as images", "पेज की फोटो सेव करें", "pdf to images|export pages", False),
)
_TONES = {"File Transfer Tools":"transfer", "Document Scanner":"scan", "Image Tools":"convert",
          "PDF Tools":"convert", "Passport Photo Tools":"photo", "QR Code Tools":"qr", "Event Galleries":"wedding"}
_ALIASES = {"pdf-compress":"pdf compressor", "image-resizer":"image resize|resize image|photo resize|300x400|photo ka size badlo",
            "bulk-qr":"bulk qr", "transfer":"file transfer|file bhejna|file bhejo|फाइल भेजें", "scan":"scan document|ocr|image to text|फोटो से टेक्स्ट",
            "photo":"passport photo", "remove-image-background":"background remover|background hatao|remove background",
            "pdf-merge":"pdf jodna|pdf jodo|पीडीएफ जोड़ें",
            "image-compressor":"photo chota karo|photo ka size kam karo|फोटो कम करें|compress image"}
_PRIMARY = {
    "scan": "document-scanner", "convert": "image-converter", "qr": "qr-code-generator",
    "qr-scan": "qr-code-scanner", "photo": "passport-size-photo-maker", "transfer": "file-transfer",
    "receive": "file-transfer", "bulk-qr": "bulk-qr-code-generator",
}


def build_registry():
    entries = {}
    for key, icon, groups, route, name, hi, desc, detail, aliases, primary in _CARDS:
        slug = _PRIMARY.get(key, route.lstrip("/"))
        if route.startswith("/qr-generator?type="):
            slug = route.split("=")[1] + "-qr-code-generator"
        seo = SEO_TOOL_PAGES.get(slug)
        fallback = SEO_TOOL_PAGES["qr-code-generator"] if icon == "qr" else {}
        if key in entries:
            raise ValueError(f"Duplicate tool key {key}")
        metadata = seo or fallback
        category = metadata.get("category", "Event Galleries")
        title = metadata.get("title", name) if seo else name
        entries[key] = dict(
            id=key, color=_TONES[category], seo_title=title,
            meta_description=seo["description"] if seo else desc.format(limit=TRANSFER_LIMIT_MB),
            related=metadata.get("related", []) + (["combine-split-pdfs"] if key in ("pdf-merge","pdf-split") else []),
            key=key, icon=icon, groups=groups, route=route, name=name, hindi=hi,
            description=desc.format(limit=TRANSFER_LIMIT_MB), detail=detail.format(limit=TRANSFER_LIMIT_MB),
            keywords="|".join(filter(None, (aliases or name.replace(" to ", " into "), _ALIASES.get(key)))), primary=primary,
            seo=seo or fallback or {"title": name, "description": desc},
            category=category,
            formats=(seo or fallback).get("formats", "Photos and videos"),
            directory_url="/" + slug if seo and key != "receive" else route,
        )
        tool = entries[key]
        tool["search_text"] = " ".join((category, groups, title, name, hi, tool["description"],
                                       tool["detail"], tool["meta_description"], tool["formats"],
                                       metadata.get("h1", "")))
    return entries


TOOLS = build_registry()
QR_DETAILS = {
    "smart-form": "फ़ॉर्म से दस्तावेज़ मँगाएँ और समय रहते उनकी समीक्षा करें।",
    "doctor": "धुंधले या छोटे प्रिंट में कोड की पठनीयता जाँचें।",
    "safety-scanner": "लिंक खोलने से पहले इस डिवाइस पर उसकी जाँच करें।",
    "smart-event": "निमंत्रण, घोषणाएँ और QuickEvent लिंक साझा करें।",
    "one-time": "तय करें कि निजी संदेश कब तक और कितनी बार पढ़ा जा सके।",
    "multi-action": "एक कोड में कई लिंक अपने पसंदीदा क्रम में रखें।",
    "dynamic": "दोबारा प्रिंट किए बिना कोड का लिंक बदलें।",
    "analytics": "देखें कि आपके पेज कितनी बार खोले गए।",
    "print-studio": "लेबल का आकार मिलीमीटर में तय करें और PDF बनाएँ।",
    "it-support": "उपकरण दर्ज करें और खराबी की रिपोर्ट पर नज़र रखें।",
    "digital-card": "संपर्क जानकारी साझा करें और vCard डाउनलोड करने दें।",
    "dashboard": "अपने कोड और दस्तावेज़ों के अनुरोध सँभालें।",
}
for slug, (icon, title, hindi, intro) in EXTRA.items():
    route = "/qr/" + slug
    meta = dict(kind="tool", category="QR Code Tools", h1=title, title=title + " | SHUBH SHARE",
                description=intro, related=[])
    TOOLS[slug] = dict(TOOLS["qr"], id=slug, key=slug, name=title, hindi=hindi, icon=icon,
                       description=intro, detail=QR_DETAILS[slug], route=route, directory_url=route, primary=False,
                       seo=meta, seo_title=title, meta_description=intro, keywords=title,
                       search_text=" ".join((title, hindi, intro)))


def directory():
    # Include task guides that share an action as well as standalone workspaces.
    by_url = {tool["directory_url"]: tool for tool in TOOLS.values()}
    for slug, seo in SEO_TOOL_PAGES.items():
        url = "/" + slug
        yield dict(url=url, category=seo["category"], h1=seo["h1"], description=seo["description"],
                   tool=by_url.get(url))
    for url, tool in by_url.items():
        if url[1:] not in SEO_TOOL_PAGES:
            yield dict(url=url, category=tool["category"], h1="QuickEvent" if tool["key"] == "wedding" else tool["name"],
                       description=tool["description"], tool=tool)


# The same registry drives jump links, workspace switches and direct public URLs.
MENU = {
    "File transfer": ("transfer", "receive"),
    "PDF tools": ("scan", "pdf-merge", "pdf-split", "pdf-compress", "image-to-pdf", "pdf-to-image"),
    "Image tools": ("image-converter", "image-resizer", "image-compressor", "image-cropper",
                    "image-rotator", "bulk-image-converter"),
    "QR tools": tuple(k for k, item in TOOLS.items() if item["category"] == "QR Code Tools"),
    "Passport tools": ("photo", "remove-image-background", "passport-photo-editor",
                       "passport-photo-compressor", "passport-photo-resizer", "passport-photo-print-sheet"),
    "QuickEvent": ("wedding",),
}
for entry in TOOLS.values():
    entry["public_url"] = entry["route"] if entry["key"] in ("transfer", "scan", "receive") else entry["directory_url"]
QR_PAGES = {t["public_url"]: t for t in TOOLS.values() if t["color"] == "qr"}

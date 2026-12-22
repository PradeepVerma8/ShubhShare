"""QuickQR tool metadata shared by the directory and dedicated workspaces."""
EXTRA = {
    "smart-form": ("file", "Smart Form QR", "स्मार्ट फ़ॉर्म", "Request and review temporary application documents."),
    "doctor": ("diagnosis", "QR Doctor", "क्यूआर जाँच", "Test readability under blur, resizing and compression."),
    "safety-scanner": ("shield", "QR Safety Scanner", "सुरक्षा स्कैनर", "Inspect a destination locally before opening it."),
    "smart-event": ("wedding", "Smart Event QR", "स्मार्ट कार्यक्रम", "Schedule invitations, announcements and QuickEvent links."),
    "one-time": ("clock", "One-Time QR", "एक बार का कोड", "Share a limited-use message with an expiry."),
    "multi-action": ("grid", "Multi-Action QR", "कई लिंक", "Publish an ordered list of links for a single code."),
    "dynamic": ("convert", "Dynamic QR", "बदलने वाला कोड", "Change the destination without reprinting your code."),
    "analytics": ("chart", "QR Analytics", "विज़िट रिपोर्ट", "Review recorded visits to your hosted pages."),
    "print-studio": ("print", "QR Print Studio", "प्रिंट स्टूडियो", "Lay out verified labels in millimetres and export a PDF."),
    "it-support": ("settings", "IT Support QR", "आईटी सहायता", "Register equipment and manage issue reports."),
    "digital-card": ("card", "Digital Visiting Card", "डिजिटल कार्ड", "Publish contact information and a downloadable vCard."),
    "dashboard": ("building", "My QR Dashboard", "मेरे क्यूआर", "Manage your hosted codes and requests."),
}
GROUPS = {
    "Popular": "qr qr-scan qr-upi qr-whatsapp qr-wifi qr-quickshare qr-url".split(),
    "Smart": list(EXTRA)[:6],
    "Business": ["bulk-qr", *list(EXTRA)[6:], "qr-contact"],
    "More": "qr-text qr-email qr-phone qr-sms qr-location qr-social".split(),
}
PUBLIC = tuple("/qr/" + key for key in EXTRA if key not in ("dashboard", "analytics"))

"""Checks shown below the worked example in each local tool."""
OUTPUT_CHECKS = {
    "passport-size-photo-maker": (
        "Does the export match the print template?",
        "For example, a 35 × 45 mm print has a 7:9 crop. At 300 DPI, multiply each side by 300 and divide by 25.4 to get about 413 × 531 pixels. Reopen the download and check both pixel counts. If the head is too large, start with a wider crop. Changing DPI alone cannot bring back a missing chin.",
    ),
    "8-passport-size-photos": (
        "What if the preview fits only six?",
        "With 5 mm margins on all sides, that landscape sheet offers 142.4 × 91.6 mm. Four columns and two rows with 2 mm gaps need 146 × 92 mm, so even the height falls short. Try landscape A4 instead of shrinking the portraits. Count all eight and measure one uncut portrait with a ruler.",
    ),
    "remove-image-background": (
        "How do I rescue missing edges?",
        "The browser loads a segmentation model from this site to estimate which pixels belong to the person. Use Restore subject on missing hair, glasses or clothing and Remove background between strands. Check the saved PNG over light and dark colours. If the model fails to load, reconnect and retry. For memory errors, close other tabs and use a smaller copy.",
    ),
    "passport-photo-background-changer": (
        "Is the colour even around the subject?",
        "Use white only when allowed. If light blue is specified, compare the corners and the area beside the neck against the same swatch. A thin rim of the old wall colour usually means the mask extends too far. Trim it gently. If the wall casts colour onto skin or clothing, retake the photo away from the wall.",
    ),
    "passport-photo-resizer": (
        "Which fit keeps the whole face?",
        "Fit inside contains the full portrait. Background padding fills spare space. Crop to fill covers the frame but can cut into the hairline. Exact dimensions with the ratio unlocked can stretch a 3:4 face into a square. If the print looks soft at its intended size, use a higher resolution original.",
    ),
    "passport-photo-editor": (
        "Are the highlights still visible?",
        "Compare the saved portrait with the source at the same zoom. If exposure adjustments erase detail on the cheeks, back off before adding contrast. Reopen the uncropped original to recover a clipped ear. If the original is already overexposed or out of focus, take another photo instead of sharpening the outline.",
    ),
    "passport-photo-compressor": (
        "Why did a file under the displayed limit fail?",
        "This tool counts 1,024 bytes per KB. For a decimal limit of 20,000 bytes, try 19 KB (19,456 bytes). Compare Size in bytes, not Size on disk. If a smaller file still fails, check the required format and pixel counts. Return to the source and raise quality if compression breaks up facial detail.",
    ),
    "passport-photo-print-sheet": (
        "Are the margins wrong or is the whole sheet smaller?",
        "For 4 × 6 inch photo paper at 300 DPI, a landscape sheet corresponds to 1,800 × 1,200 pixels. Match orientation in the print dialog. If every portrait measures small, check scaling or borderless enlargement. If only outer edges disappear, allow more space for the printer margins. Test one sheet before repeating the job.",
    ),
    "image-converter": (
        "Which file should I send?",
        "Check the recipient’s accepted formats first. Use PNG for transparent artwork, JPG for a photograph on a solid background or WebP where supported. If a quality setting saves space, compare fine details at full size. Confirm the file type in Properties before attaching it.",
    ),
    "jpg-to-png": (
        "Why does the new file still look blocky?",
        "PNG stores the decoded pixels, including JPEG blocks around high contrast edges. It cannot recover discarded detail or separate a subject from a solid backdrop. If you need a transparent layer, make a cutout first. Check the saved annotation at full size before using the larger PNG as your editing copy.",
    ),
    "png-to-jpg": (
        "What causes a dark rectangle behind the picture?",
        "JPEG combines transparent pixels with one permanent background. Match that colour to the destination page before exporting. Inspect the saved outline where translucent shadows meet the page. If small lettering develops speckles, raise quality or keep PNG for the artwork and use JPG for photos.",
    ),
    "jpg-to-webp": (
        "Is the web version worth switching to?",
        "Compare the downloaded byte counts at equal pixel dimensions. Try two quality settings from the original and look for bands in skies and smearing in foliage. If the WebP is larger or the gallery rejects it, keep serving the original JPEG.",
    ),
    "png-to-webp": (
        "Did the transparent edge survive?",
        "Place the downloaded graphic over black and then white in an editor. Both colours should show through the same openings. Compare thin strokes and antialiased edges at 100% zoom. If the colours bleed into small text, try higher quality or use the source screenshot.",
    ),
    "webp-to-jpg": (
        "How do I avoid a second round of blur?",
        "An older desktop program may read JPEG but ignore WebP. Export directly from the best source each time because another JPEG save can soften edges again. Check the solid background behind the lettering. If the banner must work on several backgrounds, send a transparent PNG instead.",
    ),
    "webp-to-png": (
        "Should I use this as my editing master?",
        "A PNG can be much larger because it stores the decoded image losslessly. Zoom into shadows before editing. If compression marks are already in the WebP, obtain the original artwork. Check the PNG on a transparency grid before building new layers around it.",
    ),
    "image-resizer": (
        "Why does the subject look stretched?",
        "At 50%, a 1,200 × 800 image becomes 600 × 400. For a 600 × 600 box, Contain leaves space above and below while Cover trims the sides. Stretch changes the proportions. Check both saved dimensions. If an enlarged image looks blurry, start with more source pixels.",
    ),
    "image-compressor": (
        "What if the smallest result is still too big?",
        "Inspect fine lines at actual size before lowering JPEG quality again. If the form permits fewer pixels, resize a copy first. For fixed dimensions, compare another accepted format instead. Check both the final byte count and the saved width against the form.",
    ),
    "image-cropper": (
        "How close should the selection be?",
        "Set the destination ratio before lining up the edges. Leave breathing room above the subject and inspect all four corners of the download. If a slanted black border remains on just one side, straighten the source first so trimming it does not cost part of the caption.",
    ),
    "image-rotator": (
        "Why are there wedges at the corners?",
        "A custom angle expands the rectangular canvas around the tilted image. If a horizon slopes slightly, try a small correction and check a horizontal reference line. Crop the saved image afterwards to remove empty corners, keeping important details inside the new boundary.",
    ),
    "bulk-image-converter": (
        "Does the ZIP contain every product?",
        "Rename front.png and front.jpg before exporting both to WebP. They can otherwise share the name front.webp. Extract the ZIP and match its contents to the source list. If a batch stalls, try smaller groups to reduce memory use and open the failing file separately to check that it decodes.",
    ),
    "image-to-pdf": (
        "How much usable space is left on each page?",
        "On portrait A4, 10 mm margins on each side leave 190 × 277 mm. A wide PNG map may look tiny beside a JPG letter. If the recipient allows mixed orientations, try Auto. Check the saved thumbnails for order and read the map legend at normal zoom.",
    ),
    "jpg-to-pdf": (
        "Is each receipt readable on paper?",
        "The converter encodes each page image as JPEG. Compare a printed subtotal with the original photo, especially faint minus signs. If the original is already fuzzy, photograph the receipt again in even light. Avoid repeatedly saving compressed copies between attempts.",
    ),
    "png-to-pdf": (
        "Why did the diagram change on a white page?",
        "Transparent areas are filled with white and the page image is encoded as JPEG. White arrows can disappear completely. If so, put a contrasting background behind the diagram before importing it. Inspect narrow coloured lines and small labels for blur in the finished PDF.",
    ),
    "pdf-to-image": (
        "Which resolution and format suit the page?",
        "An 8 × 10 inch page at 150 DPI produces about 1,200 × 1,500 pixels. Choose PNG for charts or JPG for photos. Compare the numbered download to the original page. If fonts or annotations look different, check in a PDF viewer. Links and selectable text do not carry into a bitmap.",
    ),
    "pdf-to-jpg": (
        "Can I sharpen captions with a quality slider?",
        "This renderer uses a fixed JPEG quality setting. If captions show halos or blocks, try 300 DPI on one page or switch to PNG for text. Compare the received image after sending because a messaging app may compress it again. Share the PDF when readers need working links.",
    ),
    "pdf-to-png": (
        "How much memory does fine line work need?",
        "Doubling resolution from 150 to 300 DPI creates four times as many pixels. A 2,550 × 3,300 page alone needs about 34 MB for one four-channel buffer. Inspect the thinnest lines at actual pixels. If a scan was blurry to begin with, a larger PNG cannot reconstruct the lettering.",
    ),
    "merge-pdf": (
        "Did the merged application keep its structure?",
        "A one-page letter and a three-page form should give four pages. Check the join and preview mixed paper sizes before printing. Test bookmarks and filled fields in a separate reader. If a signature must remain verifiable, send the original signed document separately.",
    ),
    "split-pdf": (
        "Is the selected range safe to share?",
        "With one unnumbered cover, printed pages 2 through 4 occupy file positions 3 through 5. Enter 3-5 and expect three individual PDFs. If using the ZIP, extract it first and inspect every page for unrelated records. Send only the intended files.",
    ),
    "compress-pdf": (
        "Which version keeps the document usable?",
        "For mostly text, try Optimize PDF structure first. Auto and Strong target embedded images. Flatten at 96 DPI for screen use or 150 DPI for more detail only if static pages are acceptable. Compare actual bytes and page counts, search for a known phrase and test a link. If a required feature disappears, keep the original.",
    ),
}

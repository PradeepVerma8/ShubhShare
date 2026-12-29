# Responsive checks

The settled phone capture restored the expected navigation and tool cards. The final homepage assertion passed at all 26 width and theme combinations. tool_presets also checked 63 directory entries, 58 workspaces and two launch links at 11 widths. The public_browser rerun passed after checking QR invalidation synchronously before the debounced redraw.

The homepage was exercised at 320, 360, 375, 390, 412, 430, 768, 820, 1024, 1280, 1366, 1440 and 1920 CSS pixels in both themes. The initial run logged no horizontal overflow. Chrome icon checks passed. Four of six initial screenshot pairs matched pixel for pixel. Desktop dark artwork differed and the first phone light capture showed a transition in progress. The test now allows additional settling time. This coverage does not certify every tool or modal.

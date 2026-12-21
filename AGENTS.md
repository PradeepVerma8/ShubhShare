# SHUBH SHARE interface

Preserve all existing icons, colorful tool badges, brand artwork, hover effects,
animations, tool cards and icon-and-text controls during UI changes. Keep icons
visible on small screens and in both themes. Use the shared SVG macros in
`templates/components/ui.html` and the QuickEvent icon sets. Use professional
SVGs for new actions. Keep accessible names on icon-only buttons.

When a button label changes, update its text node or label span so its SVG
survives the update. Check the mobile menu, search, categories, favorites,
recent tools and translated labels. Run `node tests/icons.cjs` and compare
desktop, tablet and phone screenshots in both themes before finishing UI work.

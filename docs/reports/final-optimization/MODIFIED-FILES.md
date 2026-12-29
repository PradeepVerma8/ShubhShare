# Changes in this session

| File path | Changes made | Reason |
|---|---|---|
| templates/components/home_tools.html | Use Image Converter once and include generic and Hindi keywords | Keep both search names |
| templates/home.html | Use distinct PDF suggestions and remove separate mobile CSS request | Avoid repeat links and redundant loading |
| templates/components/policy_content.html and templates/quickevent.html | Explain link-only, PIN and prior unlocks | Match existing access checks |
| static/css/home-mobile.css | Responsive spacing with dynamic viewport and dock inset | Expose QuickEvent controls |
| static/css/transfer.css | Temporary setup spacing for Send and Receive | Reduce startup movement |
| static/css/workspace.css | Move the inline help breakpoint to 400 px | Avoid shifting when Inter loads |
| static/css/tools-*.css | Rebuilt converter 6d15852cd2a880d0, passport d9794e224807cbea, scanner b8fda4f1a3bd4c9e, QR 38e9f1e163848c3b, event 20ffb922aae7a644, public 03c69cc107124cf7, transfer a8b07656b74e17cd | Shared responsive rules and sender chip spacing |
| static/js/theme.js | Map legacy converter preference ID | Keep favorites and recent entries |
| static/js/home-classic.js | Cache repeated search UI references | Limit DOM lookups |
| static/js/navigation.js and static/js/site-footer.js | Use browser layout and page notifications | Avoid startup synchronous layout |
| scripts/build_home.cjs | Bundle mobile rules inside original media query | Keep cascade and hashed caching |
| templates/components/home_assets.html and templates/components/tool_assets.html | Generated asset tags and preferences | Reference rebuilt bundles |
| static/css/home.366d76c1e4940457.css and static/css/tools-transfer.03fa7c3ed0dd2059.css | Generated CSS | Serve current rules |
| static/js/home.dfa2018b27b61120.js and static/js/home.86695e25df5b604b.js | Intermediate and final JS | Preserve audit revisions |
| tests/test_home_assets.py | Assert exact destination set and count | Detect omissions and duplicates |
| tests/test_final_home.py and tests/home_dock.cjs | Public origin, guest wording, alias and pointer regressions | Check behavior |
| tests/compression_states.cjs | Extend JPEG and WebP target matrix | Check actual output |
| tests/passport_stability.cjs | Observe startup shifts on both passport routes | Regression guard |
| tests/workspace_flows.cjs | Check actual compression state, original download notice and increased candidate bytes | Old assertion checked a hidden comparison field |
| tests/live.cjs | Opt-in local Chrome peer diagnostic | Investigate offline resolver timeout without changing the server |
| docs/reports/final-optimization/ | Fixtures, reports, traces, logs and screenshots | Reproduction and handoff |

Existing uncommitted changes outside this list predate this work. Nothing was pushed or deployed.

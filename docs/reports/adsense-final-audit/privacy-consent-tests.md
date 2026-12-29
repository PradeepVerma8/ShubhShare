# Privacy verification

Chrome used a fresh profile, temporary SQLite and a loopback HTTPS server. The fixture blocks external DNS and returns an empty response for Google's loader. No real ads were served or clicked.

The opt-out regression saves the actual form, reopens it, checks persistence and visits the five previously affected routes plus One-Time QR at 375 and 1366 CSS pixels. The guide gets an inert adapter probe. Both runs reported zero probe and ad resources. Clearing the block created no ad element.

The ads_network fixture checks excluded pages, a missing provider, denial, a delayed matching non-personalized decision (one intercepted request), revocation and navigation. Offline privacy_choices simulates storage failure, analytics withdrawal, mismatched TCF records and personalization veto. An initial DOM mock lacked dataset and was corrected. The production CMP, real cross-tab timing and back/forward cache restoration still need acceptance testing. A removed script cannot undo information already sent.

The two-tab rerun changed the actual form in a second Chrome tab and observed both blocking and unblocking in the first. Back and forward navigation also passed in the default configuration. A production provider and a confirmed back/forward cache hit remain untested.

The worker caches selected offline assets. Its allowlist excludes guide HTML and ad code. The account meta tag and ads.txt are separate from serving. The local controls are not a certified CMP.

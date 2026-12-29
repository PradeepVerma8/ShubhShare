# Advertising and privacy

Reviewed [AdSense program policies](https://support.google.com/adsense/answer/48182), [Publisher Policies](https://support.google.com/publisherpolicies/answer/10502938) and [Google consent requirements](https://support.google.com/adsense/answer/13554116). Keep placements clearly separate from action buttons and downloads. For personalized advertising in the EEA, UK and Switzerland, use a Google-certified CMP integrated with IAB TCF. Test the deployed regional choices, denial and withdrawal before enabling ads. This review cannot establish account approval.

PublicSite disables ad serving and analytics. The Playwright fixture aborts off-origin traffic and verifies this using an invalid test domain. Its JSON lines contain cumulative attempted and blocked URLs without query strings. Lighthouse uses a closed loopback proxy and checks each report for external HTTP requests. The project CDP fixture blocks external DNS and intercepts the ad loader. No live advertising is needed.

Retain the production-only verification option and ads.txt. The seller account still needs owner confirmation. The existing placement allowlist covers only the transfer-phone-to-laptop and compress-image-to-target-size guides. Keep private, error, auth and tool screens excluded. See tests/test_readiness.py, tests/test_publishing.py, tests/ads_network.cjs and tests/privacy_choices.cjs.

The previous local audit records a 30-minute Smart Form window renewed on successful upload. Cleanup is request driven and can run later. Transfer expiry, session expiry and organizer-owned Drive deletion are different operations. No live retention, provider, seller account or legal verification was performed.

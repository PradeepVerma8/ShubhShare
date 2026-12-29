# SHUBH SHARE AdSense setup

18 December 2026 · PENDING CONFIGURATION

Ads default mein band hain. Verification, seller record aur ad serving teen alag controls hain. Repository ke ads.txt mein ek Google DIRECT seller pehle se hai. Account information se exact ID match karein. Verification ke liye homepage meta tag use karein. Shared head mein ad script na lagayein. Manual guide serving ke liye slot aur verified CMP bridge alag se chahiye. [Local audit](docs/reports/ADSENSE_COMPLIANCE_REPORT.md) aur [PythonAnywhere instructions](PYTHONANYWHERE_DEPLOYMENT.md) pehle dekhein.

## 1. Public site ready karein

- Pehle [eligibility](https://support.google.com/adsense/answer/9724) check karein. Applicant ki age aur account responsibility confirm karein. Site ka HTML aur root paths aapke control mein hone chahiye. Ads ke liye traffic ya clicks purchase na karein.
- [Google site types](https://support.google.com/adsense/answer/12170421) mein public suffix platforms ke subdomains ka provision hai. [Public Suffix List](https://publicsuffix.org/list/public_suffix_list.dat) mein pythonanywhere.com hai. **Sites → New site** par sirf xpradeepz.pythonanywhere.com ki acceptance check karein. Hosting provider ka parent domain claim na karein. Final eligibility Google decide karega.
- Apna operator name, actual processing, providers, retention, complaints, deletion, charges aur face permission procedure verify karke private settings mein daalein. Contact aur Report Abuse ke real test tickets admin queue mein check karein. [Website quality](https://support.google.com/adsense/answer/7299563) ke liye instructions, credits, copyright aur links review karein. Google ki is guidance mein fixed article ya word count nahi hai.
- Owner review ke baad hi POLICIES_REVIEWED=1 aur SEO_INDEXING_ENABLED=1 karein. Signed-out visitor ke liye home aur guides public hone chahiye. HTTPS, robots, sitemap aur page source [deployment checks](PYTHONANYWHERE_DEPLOYMENT.md) se confirm karein. Live installation pehle noindex tha.
- **Ads → By site → Edit** mein [Auto ads](https://support.google.com/adsense/answer/9261307), automatic experiments aur extra placements off rakhein. Global AdSense ya Tag Manager script paste na karein.

## 2. Account ownership verify karein

**Account → Settings → Account information** se apna real publisher ID lein. Private environment mein ADSENSE_PUBLISHER_ID ko full pub- value ke saath set karein. Optional ADSENSE_CLIENT_ID matching ca-pub- value honi chahiye. Dono inconsistent hon to verification aur ads block ho jaate hain. Format check ownership prove nahi karta.

```dotenv
ADSENSE_ENABLED=false
ADSENSE_AUTO_ADS_ENABLED=false
ADSENSE_MANUAL_ENABLED=0
ADSENSE_SITE_READY=0
CERTIFIED_CMP_VERIFIED=0
ADSENSE_VERIFICATION_ENABLED=true
```

Ye verification example sirf real ID milne ke baad use karein. AdSense switches true/false aur 1/0 accept karte hain. Web app manually reload karein. Homepage source mein ek google-adsense-account meta tag ho aur uski value dashboard se exactly match ho. Tools ya guides ke head mein verification tag nahi aana chahiye. Verification se ad script start nahi hoti.

[Connect your site](https://support.google.com/adsense/answer/7584263) mein **Meta tag → Verify** use karein. **Request review** alag owner decision hai. Jab tak site, policies, consent aur support process ready na hon, submission hold karein. Policy center ko monitor karein.

## 3. Seller file alag check karein

[Google ads.txt guide](https://support.google.com/adsense/answer/12171612) follow karein. **Sites → site details → ads.txt** se exact DIRECT line ADSENSE_ADS_TXT_RECORD mein paste karein. Doosra option hai record blank rakhna aur ADSENSE_ADS_TXT_ENABLED=1 karna. Is mode mein server matching publisher value se standard record banata hai. Supplied record priority leta hai. Account mismatch ho to pehle correct karein. Koi example ID use na karein.

Agar root mein pehle se ads.txt hai to uske other seller records bhi read hote hain. Har seller, reseller, comment aur directive ko khud approve karein. Root static mapping avoid karein. Bina content ke 404 expected hai. Valid configuration par 200 text/plain aur Google DIRECT ki ek hi matching line honi chahiye. Seller file recommendation hai. Isse ads activate nahi hote.

## 4. Consent aur privacy

[Google consent requirements](https://support.google.com/adsense/answer/13554116) ke mutabik EEA, UK aur Switzerland mein personalized ads ke liye Google-certified TCF CMP chahiye. [EU consent policy](https://www.google.com/about/company/user-consent-policy/) ke disclosures, records aur withdrawal bhi check karein. Is app ka worldwide rule aur strict hai. Valid CMP response ke bina kisi guide par ads serve nahi honge.

1. **Privacy & messaging → European regulations → Create**, ya **Manage → Create message** kholein. Site, real name, privacy URL, languages, relevant partners aur purposes choose karein. Accept, refuse aur manage options clearly dikhayein. [Google message instructions](https://support.google.com/adsense/answer/10960768) se mobile aur desktop preview karein. Applicable US state messages aur doosre regions alag review karein.
2. Har enabled vendor ki policy aur applicable opt-out link public notice mein include karein. Actual list verified hone tak extra vendors off rakhein. [Required disclosures](https://support.google.com/adsense/answer/1348695) ko local implementation se match karein.
3. /cookies#choices par local blocks, analytics aur recent tools manage hote hain. Dono ad blocks clear karna consent nahi hai. **Turn off optional features** local ads block karta hai, recent tools clear karta hai aur measurement withdraw karta hai. Provider record alag hai. Eligible guide par **Manage advertising consent** se vendor permissions withdraw karein. Consent change par unit remove ho sakta hai. Pehle load hua script completely unload karne ke liye tab close karein.
4. [Google Privacy & messaging API](https://developers.google.com/funding-choices/fc-api-docs) normally existing Google tag use karti hai. Sirf dashboard message publish karne se yahan pehle se CMP load nahi hota. Provider-supported independent initialization zaroori hai. Agar available nahi hai, compatible certified provider use karein ya ads off rakhein. Google ke supported implementation mein revocation ke liye googlefc callbackQueue aur showRevocationMessage API dekhein.
5. GA4 optional hai. GA4_MEASUREMENT_ID blank rakhein jab tak public notice, recording of permissions, session cookies aur regional controls verify nahi hote. Enhanced measurement of search, outbound clicks aur forms, Google signals aur ad linking off rakhein. Sirf anonymous, clean individual articles without placements eligible hain. [Google Analytics privacy guidance](https://support.google.com/analytics/answer/6366371) dekhein.

### Developer integration contract

The reviewed provider-specific file must live at `static/js/certified-cmp.js`. It is intentionally absent. The local loader runs it only on eligible pages after checking the URL, frame and browser signals. Initialize the provider’s official TCF API or its supported stub before the local script finishes. Expose `window.quickShareCMP.open()` for the real withdrawal dialog and `subscribe(callback)` for current and updated decisions. Supply the following fields from the provider.

| Field | Required meaning |
| --- | --- |
| status | complete only after an actual decision |
| tcString | Current provider value matching the live TCF event. Never fabricate, log or persist it in this adapter. |
| tcfReady and googleAdsAllowed | Both strictly true only after the provider has checked vendor, purpose, geography, disclosures and publisher restrictions |
| personalized | Explicit boolean reflecting whether personalization is authorized and possible for this request. If uncertain, deny the request. |

Emit denial immediately for failure or withdrawal. Never inject an ad in the bridge. The guide also requires the completed TCF event and purpose 1 consent. Use [current TCF integration guidance](https://support.google.com/adsense/answer/9804260), including v2.3 vendor disclosure. Test the provider in its supported preview with ad traffic blocked. Check rejection, personalized and other choices, withdrawal, GPC, DNT, multiple tabs and failure. No synthetic consent strings or constant approval callbacks in production.

## 5. Approval ke baad bhi activation manual hai

Actual provider test, disclosures aur Google approval ke baad hi CERTIFIED_CMP_VERIFIED=1 aur ADSENSE_SITE_READY=1 karein. PythonAnywhere HTTPS profile ko PYTHONANYWHERE_PUBLISHING=1, SHUBH_HTTPS_ONLY=1 aur stable secret ki zaroorat hai. Database mode switch na karein.

**Ads → By ad unit → Display ads** se sirf reviewed article ke liye real responsive unit banayein. Slot blank rakhenge to us article par placement nahi hoga.

| Reviewed candidate | Environment setting |
| --- | --- |
| /guides/transfer-phone-to-laptop | ADSENSE_TRANSFER_GUIDE_SLOT |
| /guides/compress-image-to-target-size | ADSENSE_COMPRESSION_GUIDE_SLOT |

Existing placement article ke beech mein hai. Actual layout, sticky elements, mobile spacing aur controls ki distance check karein. **Adsense manual** ke liye ADSENSE_MANUAL_ENABLED=1 karein aur ADSENSE_ENABLED=true sabse last mein, sirf jab aap serve karna chahte hain. Auto ads off rakhein. Khud live ads click ya repeated reload karke test na karein. Band karne ke liye ADSENSE_ENABLED=false karke reload karein. Existing open pages aur cache bhi review karein.

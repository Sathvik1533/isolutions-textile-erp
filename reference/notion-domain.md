Here is the result of "fetch" for the Page with URL https://app.notion.com/p/42c4a2168ec0818cb51bed7a7f1f2138 as of 2026-12-04T16:18:25.777Z:
<page url="https://app.notion.com/p/42c4a2168ec0818cb51bed7a7f1f2138" icon="🌐">
<ancestor-path>
<parent-page url="https://app.notion.com/p/42c4a2168ec08171b96cf53b2f7f6dae" title="Textile ERP — Master Project Blueprint"/>
</ancestor-path>
<properties>
{"title":"07 — Domain Purchase, Hosting & Website–Mobile Connectivity (Proposal)"}
</properties>
<iconMetadata>{"type":"emoji","emoji":"🌐"}</iconMetadata>
<content>
<callout icon="🌐" color="blue_bg">
English: Buy one company-owned domain for the ERP ecosystem. Website and mobile use a common secure API. No separate mobile domain is needed.

Hinglish: Ek company-owned domain kaafi hai. Website aur mobile same secure API use karenge. Mobile ke liye alag domain kharidna zaroori nahi.

हिंदी: कंपनी के नाम पर एक डोमेन पर्याप्त है। वेबसाइट और मोबाइल एक ही सुरक्षित API इस्तेमाल करेंगे। मोबाइल के लिए अलग डोमेन खरीदना आवश्यक नहीं।
</callout>

## 1. Domain map — example only

| Address | Priority | English | Hinglish | हिंदी |
| --- | --- | --- | --- | --- |
| [yourtextileerp.com](http://yourtextileerp.com) | P1 | Main product site | Main product website | मुख्य प्रोडक्ट वेबसाइट |
| [erp.yourtextileerp.com](http://erp.yourtextileerp.com) | P0 | ERP web login and reports | ERP login aur reports | ERP लॉगिन और रिपोर्ट |
| [api.yourtextileerp.com](http://api.yourtextileerp.com) | P0 | Shared web/mobile HTTPS API | Dono ka common backend | दोनों का साझा बैकएंड |
| [files.yourtextileerp.com](http://files.yourtextileerp.com) | P1 optional | Private authorized file delivery | Authorized PDF/Excel download | अधिकृत PDF/Excel डाउनलोड |
| [staging.yourtextileerp.com](http://staging.yourtextileerp.com) | P1 | Restricted testing, separate API/data | Alag testing environment | अलग टेस्टिंग वातावरण |
| [status.yourtextileerp.com](http://status.yourtextileerp.com) | P2 | Optional independent service status | Service status | सेवा की स्थिति |
| [support.yourtextileerp.com](http://support.yourtextileerp.com) | P2 | Optional help and documentation | Customer help | ग्राहक सहायता |
| [admin.yourtextileerp.com](http://admin.yourtextileerp.com) | P3 | Optional future portal; not initially required | Abhi alag admin portal nahi | अभी अलग एडमिन पोर्टल नहीं |

Example name is illustrative; availability, trademark and price not checked. If company already owns a suitable domain, reuse it with subdomains. Subdomains normally have no separate registration fee; hosting and DNS services may cost extra.

## 2. Platform mapping

| Requirement | Existing desktop | ERP website | ERP mobile |
| --- | --- | --- | --- |
| Domain | Existing setup unchanged | erp subdomain | No separate registration |
| Backend | Existing C#/.NET unchanged | Shared HTTPS API | Same HTTPS API |
| Hosting | Existing infrastructure | Web frontend + API | Native app installed; shared API hosted |
| Authentication | Existing ERP | Secure session/cookies or approved token flow | OS secure token storage, independent session |
| Distribution | Existing installer | Browser URL | Android/iOS store or approved enterprise distribution |
| App identity | Existing | Web origin | Unique package/bundle ID, e.g. [com.yourtextileerp.app](http://com.yourtextileerp.app) |
| Links | Existing | HTTPS report links | Optional verified Android App Links/iOS Universal Links; fallback website |
| Data | Existing SQL Server | Authorized read-only ERP data | Same authorized ERP data |

English: Same API contracts, permissions, totals, settings and configuration versions. Separate responsive layouts; no forced desktop changes. Native mobile app does not require web hosting for its binary, but needs hosted backend and store/distribution setup.

Hinglish: Website aur mobile ka backend, data aur permissions same. Layout device ke hisaab se. Desktop ERP unchanged. Mobile app ke liye package ID, signing aur distribution chahiye, alag domain nahi.

हिंदी: वेबसाइट और मोबाइल का बैकएंड, डेटा और परमिशन समान होंगे। लेआउट डिवाइस के अनुसार होगा। डेस्कटॉप ERP में बदलाव नहीं। मोबाइल ऐप के लिए पैकेज ID, साइनिंग और वितरण चाहिए, अलग डोमेन नहीं।

## 3. Purchase and setup checklist

| Priority | Task | Hinglish | हिंदी |
| --- | --- | --- | --- |
| P0 | Check existing company domain, brand/trademark and availability; choose .com or .in based on brand | Pehle existing domain check | पहले मौजूदा डोमेन जाँचें |
| P0 | Register in company-controlled account; MFA, recovery, registrar lock, auto-renew and billing alerts | Company ke control mein domain | कंपनी के नियंत्रण में डोमेन |
| P0 | Managed DNS; configure A/AAAA or CNAME as hosting requires; document records | DNS se correct server connect | DNS से सही सर्वर जोड़ें |
| P0 | HTTPS certificates for each public hostname, automatic renewal; TLS monitoring | Har public address HTTPS | हर सार्वजनिक पते पर HTTPS |
| P0 | Host API behind reverse proxy/load balancer; private DB network | Database public nahi | डेटाबेस सार्वजनिक नहीं |
| P0 | Secure connection to existing ERP SQL Server via private network/VPN or approved gateway; read-only least privilege | Existing ERP secure connection | मौजूदा ERP से सुरक्षित कनेक्शन |
| P0 | Production and staging isolation, separate credentials, sanitized test data | Testing aur live alag | टेस्टिंग और लाइव अलग |
| P0 | Privacy policy, support URL, app signing keys and store accounts as required | App publish ki preparation | ऐप प्रकाशन की तैयारी |
| P1 | CDN for static assets, compression, cache rules, monitoring and backups | Website fast aur reliable | वेबसाइट तेज़ और भरोसेमंद |
| P1 | Verified deep links, API versioning and backward compatibility | Purana mobile version bhi chale | पुराना मोबाइल वर्ज़न भी चले |
| P1 | Email domain DNS: SPF, DKIM, DMARC if using company email; provider verification | Email delivery aur identity | ईमेल डिलीवरी और पहचान |

## 4. Security and performance

- Website and mobile never connect directly to public database ports. Use shared authenticated API, rate limits, current authorization and scoped cache. Existing ERP remains read-only from reporting backend.
- Browser: exact allowed CORS origins, secure HttpOnly cookies where applicable, CSRF protection, no wildcard credentialed CORS. Native app: secure OS token storage, no embedded database credentials. Independent sessions and existing 15-minute idle policy unchanged.
- Private document delivery: short-lived authorized URLs or authenticated streaming; no public bucket; revoke access where possible, expire files; already downloaded copies cannot be recalled.
- DNS and CDN do not make SQL queries faster. Optimize database, API and UI separately. CDN cache only safe public static assets; private reports and user data must not enter shared public caches.
- Select hosting region near users and ERP database based on measured latency and data residency. Avoid unnecessary cross-region database calls. Monitor DNS/TLS expiry, uptime, p95 API latency, errors, backup recovery and app compatibility.
- Use versioned API such as /api/v1; staged rollout and rollback; mobile store updates can lag website releases. Maintain compatible API versions.
- Optional company email domain uses DNS verification; existing company-specific email/WhatsApp configuration and permissions remain unchanged. No new sending feature approved.

Hinglish: Domain sirf address hai. Speed ke liye hosting location, SQL optimization, CDN static files aur API response improve karna hoga. HTTPS, private database, permissions aur secure file download mandatory design goals hain.

हिंदी: डोमेन केवल पता है। गति के लिए होस्टिंग स्थान, SQL सुधार, स्टैटिक फ़ाइल CDN और API रिस्पॉन्स सुधारना होगा। HTTPS, निजी डेटाबेस, परमिशन और सुरक्षित फ़ाइल डाउनलोड मुख्य डिज़ाइन लक्ष्य हैं।

## 5. Cost and rollout

| Item | Cost type | Initial recommendation |
| --- | --- | --- |
| Registered domain | Annual renewal | One domain or reuse existing |
| Subdomains | Normally no registration charge | ERP and API first |
| DNS/TLS | Free or paid depending on provider | Managed DNS, automated certificates |
| Frontend/API hosting | Recurring | Size to measured workload |
| Database/storage/network | Recurring | See section 06; private connectivity |
| App distribution | Platform-dependent | Verify current store fees and policies |
| Email/WhatsApp | Provider-dependent | Existing approved communication scope |
| Monitoring/backup | Recurring | Budget from launch |

No current prices quoted. Domain registration does not include hosting, databases, email or app store fees automatically. Compare renewal prices, ownership, support and recovery before buying.

English: First confirm existing domain and brand, hosting location and ERP connectivity. Then configure DNS, HTTPS, staging, shared API and website. Connect mobile to the same versioned API, test permissions, performance, deep links and releases.

Hinglish: Pehle domain aur hosting confirm karo. Phir DNS, HTTPS, staging, common API aur website setup. Mobile same API se connect karke security aur performance test karo.

हिंदी: पहले डोमेन और होस्टिंग तय करें। फिर DNS, HTTPS, स्टेजिंग, साझा API और वेबसाइट सेटअप करें। मोबाइल को उसी API से जोड़कर सुरक्षा और प्रदर्शन जाँचें।

## 6. Pending decisions

Actual brand/domain ownership, availability, registrar, hosting provider, region, private ERP connectivity, deployment budget, mobile platforms/distribution, email domain and operational owner remain unconfirmed. This is a proposal; no purchase, DNS change, hosting deployment or desktop modification performed.

Related: <mention url="https://app.notion.com/p/42c4a2168ec081d49f81f46769c5960d">06 — Multi-Database Architecture & Client Impact (Proposal)</mention>
</content>
</page>
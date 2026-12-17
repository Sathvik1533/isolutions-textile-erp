Here is the result of "fetch" for the Page with URL https://app.notion.com/p/42c4a2168ec08194b2ecf31747acb806 as of 2026-12-04T18:38:52.343Z:
<page url="https://app.notion.com/p/42c4a2168ec08194b2ecf31747acb806" icon="🌐">
<ancestor-path></ancestor-path>
<properties>
{"title":"02 — Website & App Page Blueprint"}
</properties>
<iconMetadata>{"type":"emoji","emoji":"🌐"}</iconMetadata>
<content>
| Page / Screen | Platform | Purpose | Key features | Requested visuals | Status |
| --- | --- | --- | --- | --- | --- |
| Login | Both | Sign in / Login karna / लॉगिन करना | Username, password | Business-style mockup | Requirements captured |
| Company Selection | Both | Choose workspace / Workspace chunna / कंपनी चुनना | Company, branch, outlet, year | Mobile mockup | Requirements captured |
| Shell Module | Both | Open reports / Reports dekhna / रिपोर्ट देखना | Dynamic menu | Web and mobile mockups | Requirements captured |
| Report Grid | Both | View records / Data dekhna / डेटा देखना | Dynamic columns and rows; horizontal and vertical scrolling | Report mockup | Requirements captured |

## Login Page — SQL verification (confirmed)

<b>English:</b> The user enters User Name and Password. Verify the User Name against the existing SQL Server table <code>Users</code> only after the Login button is clicked. Do not display a username suggestion dropdown while typing.

<b>Hinglish:</b> User Name aur Password type karne ke baad Login button dabane par hi SQL Server ki <code>Users</code> table se User Name verify hoga. Type karte waqt username ki dropdown list nahi dikhegi.

<b>हिंदी:</b> यूज़र नेम और पासवर्ड भरने के बाद लॉगिन बटन दबाने पर ही SQL Server की <code>Users</code> टेबल से यूज़र नेम की जाँच होगी। टाइप करते समय यूज़र नेम की ड्रॉपडाउन लिस्ट नहीं दिखेगी।

| SQL configuration | Value |
| --- | --- |
| Table name | <code>Users</code> |
| User Name column | <code>username</code> (provided by Mama) |
| User identifier | <code>useri</code> (spelling pending verification) |
| Password hash column | <code>passwordhash</code> (provided by Mama) |
| Password verification method | Existing C# method; exact algorithm pending verification |

Implementation safeguard: Backend-only authentication, parameterized queries, password verification before granting access, and a generic invalid-login message. Actual schema and password storage are not verified. Requirement confirmed; implementation pending.

### Authentication flow — visual concept approved by Mama

English: Verify the entered password against <code>passwordhash</code> on the backend using the existing compatible verification method. Successful authentication opens Company Selection; invalid credentials show a generic error and keep the user on Login. Never return password hashes to the client.

Hinglish: Backend mein <code>passwordhash</code> verify hone ke baad hi login allow hoga. Sahi login par Company Selection khulega; galat login par error dikhega. Password hash website ya mobile app ko nahi bhejna hai.

हिंदी: बैकएंड में <code>passwordhash</code> की जाँच के बाद ही लॉगिन होगा। सही लॉगिन पर कंपनी सिलेक्शन खुलेगा। गलत लॉगिन पर एरर दिखेगा। पासवर्ड हैश वेबसाइट या मोबाइल ऐप को नहीं भेजना है।

Visual approval recorded; images not embedded. Exact hashing algorithm and user identifier spelling remain pending. No implementation or live SQL test performed.

## Company Selection — SQL tables and dependent dropdowns (confirmed)

| Selection field | Exact SQL table | Confirmed data source |
| --- | --- | --- |
| Company Name | <code>Company</code> | Only companies authorized for the logged-in user |
| Branch Selection | <code>branch</code> | Authorized branches belonging to selected company |
| Outlet Selection | <code>outlet</code> | Authorized outlets belonging to selected branch |
| Year Selection | <code>FinancialYear</code> | Financial years belonging to selected company |

<b>English:</b> Load all four selection fields from the specified existing SQL tables. After selecting a company, show only its branches. After selecting a branch, show only its outlets. Show only financial years belonging to the selected company.

<b>Hinglish:</b> Chaaro selection fields ka data upar di gayi SQL tables se aayega. Company select karne par sirf uski branches aur branch select karne par sirf uske outlets dikhenge. Financial Year mein sirf selected Company ke financial years dikhenge.

<b>हिंदी:</b> चारों फ़ील्ड का डेटा ऊपर दी गई SQL टेबल से आएगा। कंपनी चुनने पर सिर्फ उसी कंपनी की ब्रांच दिखेंगी। ब्रांच चुनने पर सिर्फ उसी ब्रांच के आउटलेट दिखेंगे। Financial Year में सिर्फ चुनी गई कंपनी के वित्तीय वर्ष दिखेंगे।

<b>User-wise Company, Branch & Outlet Permission — confirmed</b>

English: Show only companies authorized for the logged-in user, authorized branches within the selected company, and authorized outlets within the selected branch. Enforce all three permissions on the backend for subsequent requests on both web and mobile.

Hinglish: User ko sirf permission wali companies, selected company ki permission wali branches aur selected branch ke permission wale outlets dikhenge. Website aur mobile app dono ke liye backend teeno permissions check karega.

हिंदी: यूज़र को सिर्फ परमिशन वाली कंपनियाँ, चुनी गई कंपनी की परमिशन वाली ब्रांच और चुनी गई ब्रांच के परमिशन वाले आउटलेट दिखेंगे। वेबसाइट और मोबाइल ऐप दोनों के लिए बैकएंड तीनों परमिशन चेक करेगा।

### Permission SQL table mapping — confirmed

| Permission | Exact SQL table |
| --- | --- |
| Company Permission | <code>branch</code> |
| Branch Permission | <code>branch</code> |
| Outlet Permission | <code>outlet</code> |

English: Company and branch permission data comes from <code>branch</code>; outlet permission data comes from <code>outlet</code>.

Hinglish: Company aur Branch ki permission <code>branch</code> table se aur Outlet ki permission <code>outlet</code> table se aayegi.

हिंदी: कंपनी और ब्रांच की परमिशन <code>branch</code> टेबल से और आउटलेट की परमिशन <code>outlet</code> टेबल से आएगी।

Pending: Exact column names, user-permission matching logic, table relationships and financial year SQL join/filter implementation. Backend must enforce authorized access. Requirement confirmed; implementation pending.

## Report Grid — Design 2 visual approval by Mama

English: Approved visual reference is the second Grey Purchase Inward mockup: report header, dynamic buttons and filters, scrollable SQL result grid with horizontal and vertical scrollbars, and a bottom summary area. Buttons and filters come from each report's <code>.sql</code> file; grid columns and rows come from the query result.

Hinglish: Dusra Grey Purchase Inward design approve hai. Report header, dynamic buttons aur filters, horizontal aur vertical scrollbar wala SQL data grid aur neeche summary area rahega. Buttons aur filters report ki <code>.sql</code> file se aayenge; grid ka data SQL result se aayega.

हिंदी: दूसरा Grey Purchase Inward डिज़ाइन मंज़ूर है। रिपोर्ट हेडर, डायनामिक बटन और फ़िल्टर, दोनों दिशाओं में स्क्रॉल होने वाला SQL डेटा ग्रिड और नीचे समरी का हिस्सा रहेगा। बटन और फ़िल्टर रिपोर्ट की <code>.sql</code> फ़ाइल से आएँगे; ग्रिड का डेटा SQL रिज़ल्ट से आएगा।

Status: Visual concept approved; implementation pending. Mockup data is illustrative. Summary formulas, export actions, extra navigation modules and mobile adaptation are not yet finalized. Image is not embedded.

## Password Changes — Existing ERP Only — confirmed by Mama

English: Password changes are managed exclusively through the existing ERP software. Website and mobile app must not provide a Change Password feature or update password hashes in SQL. Authentication continues through the backend using the existing <code>Users</code> table and compatible password verification logic.

Hinglish: Password change sirf existing ERP software se hoga. Website aur mobile app mein Change Password option nahi hoga aur SQL mein passwordhash update nahi karenge. Login existing <code>Users</code> table aur compatible backend password verification logic se hoga.

हिंदी: पासवर्ड सिर्फ़ मौजूदा ERP सॉफ़्टवेयर से बदला जाएगा। वेबसाइट और मोबाइल ऐप में Change Password का विकल्प नहीं होगा और SQL में पासवर्ड हैश अपडेट नहीं किया जाएगा। Login मौजूदा <code>Users</code> टेबल और बैकएंड के पासवर्ड वेरिफ़िकेशन से होगा।

Status: Confirmed. Existing password hash verification compatibility and handling of active sessions after an ERP password change remain pending. Implementation pending.

## Smart Automatic Context Selection — confirmed by Mama

English: After successful login, automatically select Company, Branch, Outlet and Financial Year at each step when exactly one eligible authorized option exists. When multiple eligible options exist, require user selection. Respect dependent relationships and backend permissions. Once all four selections are valid, directly open the Shell Module without an extra Continue action. If any required selection has no eligible option, do not open the Shell Module; show an appropriate access message. Apply to website and mobile. Report data still requires manual Search.

Hinglish: Login ke baad Company, Branch, Outlet aur Financial Year mein jahan sirf ek authorized eligible option ho, automatically select hoga. Multiple options hone par user select karega. Dependent dropdown aur backend permissions apply hongi. Chaaron selections valid hote hi bina extra Continue button ke direct Shell Module open hoga. Koi required authorized option nahi ho toh Shell Module open nahi hoga aur access message dikhega. Website aur mobile dono mein yahi rule rahega. Report data manual Search se hi load hoga.

हिंदी: Login के बाद कंपनी, ब्रांच, आउटलेट और वित्तीय वर्ष में जहाँ सिर्फ़ एक अधिकृत और उपलब्ध विकल्प होगा, वह अपने आप चुना जाएगा। कई विकल्प होने पर यूज़र चुनेगा। संबंधित विकल्पों और बैकएंड परमिशन के नियम लागू होंगे। चारों विकल्प सही होते ही बिना अतिरिक्त Continue बटन के सीधे Shell Module खुलेगा। कोई ज़रूरी अधिकृत विकल्प नहीं होने पर Shell Module नहीं खुलेगा और एक्सेस का मैसेज दिखेगा। वेबसाइट और मोबाइल ऐप दोनों में यही नियम होगा। रिपोर्ट डेटा Search दबाने पर ही आएगा।

Status: Requirement confirmed. Exact SQL mappings, empty-state message and implementation remain pending.

## Direct Context Switching from Shell Header — confirmed by Mama

English: The Shell Module header must allow direct changes to Company, Branch, Outlet and Financial Year without logout or navigation to a separate selection page. Apply dependent authorized options and automatic selection when exactly one eligible option exists; require manual selection for multiple options. Validate the complete new context on the backend before activating it. Refresh the authorized report menu and restore only the matching authorized workspace; preserve previous context tabs independently within the valid session. New report data still requires manual Search. Apply to website and mobile with responsive header controls.

Hinglish: Shell Module ke header se Company, Branch, Outlet aur Financial Year direct change honge. Logout ya alag selection page ki zaroorat nahi hogi. Dependent authorized options aur single-option auto-selection apply honge; multiple options mein user select karega. Naya context activate karne se pehle backend validation hoga. Authorized report menu refresh hoga aur sirf matching authorized workspace restore hoga. Purane context ki tabs valid session mein alag maintain hongi. Nayi report ka data manual Search se hi aayega. Website aur mobile mein screen ke hisaab se header controls rahenge.

हिंदी: Shell Module के हेडर से कंपनी, ब्रांच, आउटलेट और वित्तीय वर्ष सीधे बदले जा सकेंगे। Logout या अलग सिलेक्शन पेज की ज़रूरत नहीं होगी। संबंधित अधिकृत विकल्प दिखेंगे और सिर्फ़ एक विकल्प होने पर वह अपने आप चुना जाएगा। कई विकल्प होने पर यूज़र चुनेगा। नया कॉन्टेक्स्ट एक्टिव करने से पहले बैकएंड वेरिफ़िकेशन होगा। अधिकृत रिपोर्ट मेनू रिफ़्रेश होगा और सिर्फ़ सही अधिकृत वर्कस्पेस वापस आएगा। पुराने कॉन्टेक्स्ट की टैब वैध सेशन में अलग रहेंगी। नई रिपोर्ट का डेटा Search दबाने पर ही आएगा। वेबसाइट और मोबाइल में स्क्रीन के हिसाब से हेडर कंट्रोल होंगे।

Status: Confirmed. Exact responsive header layout, incomplete selection handling and SQL mappings remain pending. Implementation pending.

## Shell Module Tree Menu Layout — confirmed by Mama

English: Use an expandable and collapsible hierarchical Tree Menu for configuration-driven authorized report groups and their reports. Apply to website and mobile, with responsive presentation. Retain Report Name Live Search, user-company Favourite Reports and last 10 Recent Reports. Selecting a report follows existing report tab rules and mandatory manual Search for newly opened reports. No fixed group or report count.

Hinglish: Shell Module mein configuration-driven authorized report groups aur reports ka expandable/collapsible Tree Menu rahega. Website aur mobile dono mein screen ke hisaab se layout rahega. Report Name Live Search, User + Company-wise Favourite Reports aur last 10 Recent Reports rahengi. Report select karne par existing tab rules apply honge aur nayi report ka data manual Search se load hoga. Group/report count fixed nahi hoga.

हिंदी: Shell Module में कॉन्फ़िगरेशन से आने वाले अधिकृत रिपोर्ट ग्रुप और रिपोर्ट का Tree Menu होगा, जिसे खोल और बंद कर सकेंगे। वेबसाइट और मोबाइल ऐप में स्क्रीन के हिसाब से लेआउट होगा। Report Name Live Search, यूज़र और कंपनी के हिसाब से Favourite Reports और आखिरी 10 Recent Reports रहेंगी। रिपोर्ट चुनने पर मौजूदा टैब के नियम लागू होंगे और नई रिपोर्ट का डेटा Search दबाने पर आएगा। ग्रुप और रिपोर्ट की संख्या तय नहीं होगी।

Status: Tree Menu selected instead of card menu or mixed layout. Hide/Show confirmed below. Responsive mobile presentation and initial expanded groups remain pending. Implementation pending.

## Tree Menu Hide / Show — confirmed by Mama

English: Provide a Hide/Show control for the Shell Module Tree Menu on website and mobile. Hiding the menu makes more screen space available for reports; showing it restores navigation. Preserve open report tabs, filters, loaded results, and active context when toggling the menu. Proposed control: menu icon in the header. No report SQL execution is triggered by this action.

Hinglish: Website aur mobile mein Shell Module Tree Menu ka Hide/Show option rahega. Hide karne par report ke liye zyada screen space milega; Show karne par menu wapas dikhega. Open report tabs, filters, loaded data aur active context same rahenge. Header mein menu icon proposed hai. Is action se report SQL execute nahi hoga.

हिंदी: वेबसाइट और मोबाइल ऐप में Shell Module Tree Menu को छिपाने और दिखाने का विकल्प होगा। मेनू छिपाने पर रिपोर्ट के लिए ज़्यादा स्क्रीन स्पेस मिलेगा और दिखाने पर नेविगेशन वापस आएगा। खुली रिपोर्ट टैब, फ़िल्टर, लोड किया गया डेटा और एक्टिव कॉन्टेक्स्ट वैसे ही रहेंगे। हेडर में मेनू आइकन प्रस्तावित है। इस काम से रिपोर्ट SQL नहीं चलेगा।

Status: Hide/Show confirmed. Header icon and state preservation follow the proposed design. Default visibility confirmed below. Exact mobile presentation remains pending. Implementation pending.

## Default Visible Tree Menu after Login — confirmed by Mama

English: On each successful login, when the Shell Module opens after authorized context selection, the Tree Menu is visible by default on website and mobile. Users may hide or show it during the session. A previous session's hidden state must not override the default visible state on the next login. No permanent Hide/Show preference is required.

Hinglish: Har successful Login ke baad authorized context select hone par Shell Module ka Tree Menu website aur mobile dono mein default visible rahega. Session ke andar user Hide/Show kar sakta hai. Pichhle session ka hidden state naye Login par apply nahi hoga. Hide/Show preference permanently save karne ki zaroorat nahi hai.

हिंदी: हर सफल Login के बाद अधिकृत कॉन्टेक्स्ट चुनने पर Shell Module का Tree Menu वेबसाइट और मोबाइल ऐप में डिफ़ॉल्ट रूप से दिखाई देगा। यूज़र सेशन के दौरान मेनू छिपा या दिखा सकता है। पिछले सेशन में छिपाया गया मेनू नए Login पर फिर दिखाई देगा। Hide/Show सेटिंग स्थायी रूप से सेव करने की ज़रूरत नहीं है।

Status: Default visible on each login confirmed. Initial group expansion confirmed below. Exact mobile presentation and implementation remain pending.

## Default Collapsed Report Groups after Login — confirmed by Mama

English: On every new successful login, after authorized context selection, show the Tree Menu by default with all dynamic report groups collapsed on website and mobile. Users can expand or collapse groups during the session. The previous session's expanded groups must not override the new-login default. This requirement applies to report groups; initial Favourite and Recent section expansion remains to be specified.

Hinglish: Har naye successful Login ke baad authorized context select hone par Tree Menu visible rahega, lekin website aur mobile dono mein sabhi dynamic report groups default collapsed rahenge. User session mein groups expand/collapse kar sakta hai. Pichhle session ke expanded groups naye Login par restore nahi honge. Favourite aur Recent sections ka default expansion alag se decide karna hai.

हिंदी: हर नए सफल Login के बाद अधिकृत कॉन्टेक्स्ट चुनने पर Tree Menu दिखाई देगा, लेकिन वेबसाइट और मोबाइल ऐप में सभी डायनामिक रिपोर्ट ग्रुप डिफ़ॉल्ट रूप से बंद रहेंगे। यूज़र सेशन के दौरान ग्रुप खोल या बंद कर सकता है। पिछले सेशन में खुले ग्रुप नए Login पर वापस नहीं खुलेंगे। Favourite और Recent सेक्शन की शुरुआती स्थिति अलग से तय करनी है।

Status: Default collapsed report groups confirmed. Simultaneous group expansion confirmed below. Favourite/Recent section defaults, exact mobile presentation and implementation remain pending.

## Multiple Report Group Expansion — confirmed by Mama

English: Allow multiple authorized report groups in the Tree Menu to remain expanded simultaneously on website and mobile. Expanding another group must not automatically collapse previously expanded groups. Each group can be expanded or collapsed independently. All dynamic report groups start collapsed on each new login. Group expansion does not execute report SQL or change open report tabs.

Hinglish: Website aur mobile ke Tree Menu mein ek saath multiple authorized Report Groups expanded reh sakte hain. Doosra group open karne par pehla group automatically close nahi hoga. Har group independently expand/collapse ho sakta hai. Har naye Login par sabhi dynamic report groups collapsed rahenge. Group expand karne se report SQL execute nahi hoga aur open report tabs change nahi hongi.

हिंदी: वेबसाइट और मोबाइल ऐप के Tree Menu में एक साथ कई अधिकृत रिपोर्ट ग्रुप खुले रह सकते हैं। दूसरा ग्रुप खोलने पर पहला ग्रुप अपने आप बंद नहीं होगा। हर ग्रुप को अलग से खोल या बंद कर सकते हैं। हर नए Login पर सभी डायनामिक रिपोर्ट ग्रुप बंद रहेंगे। ग्रुप खोलने से रिपोर्ट SQL नहीं चलेगा और खुली रिपोर्ट टैब नहीं बदलेंगी।

Status: Independent simultaneous group expansion confirmed. Favourite/Recent section defaults confirmed below. Exact mobile presentation and implementation remain pending.

## Default Favourite and Recent Section States — confirmed by Mama

English: On every new successful login, when the Shell Module opens after authorized context selection, show the Tree Menu with Favourite Reports expanded, Recent Reports collapsed, and all dynamic report groups collapsed. Apply on website and mobile. Users may independently expand or collapse sections during the session. Previous session expansion states do not override these login defaults. Permanent user-company favourite and last 10 recent report preferences remain unchanged; no report data query is triggered by expansion.

Hinglish: Har naye successful Login ke baad authorized context select hone par Tree Menu visible rahega. Favourite Reports default expanded, Recent Reports default collapsed aur sabhi dynamic Report Groups collapsed rahenge. Website aur mobile dono mein yahi rule rahega. User session mein sections independently expand/collapse kar sakta hai. Pichhle session ki expansion state naye Login par apply nahi hogi. Permanent User + Company-wise Favourites aur last 10 Recent Reports unchanged rahengi; section expand karne se report data query nahi chalegi.

हिंदी: हर नए सफल Login के बाद अधिकृत कॉन्टेक्स्ट चुनने पर Tree Menu दिखाई देगा। Favourite Reports डिफ़ॉल्ट रूप से खुली रहेंगी, Recent Reports बंद रहेंगी और सभी डायनामिक रिपोर्ट ग्रुप बंद रहेंगे। वेबसाइट और मोबाइल ऐप दोनों में यही नियम होगा। यूज़र सेशन में हर सेक्शन अलग से खोल या बंद कर सकता है। पिछले सेशन की स्थिति नए Login पर लागू नहीं होगी। यूज़र और कंपनी के हिसाब से स्थायी Favourite Reports और आखिरी 10 Recent Reports वैसे ही रहेंगी। सेक्शन खोलने से रिपोर्ट डेटा की SQL क्वेरी नहीं चलेगी।

Status: Favourite expanded and Recent collapsed defaults confirmed. Independent section toggles follow the proposed interaction design. Exact mobile placement and implementation remain pending.

## Resizable Desktop Tree Menu — confirmed by Mama

English: Provide a mouse-draggable divider between the desktop website Tree Menu and report workspace so users can resize the menu width. Preserve open report tabs, filters, loaded results and context while resizing. The report workspace adjusts to the available width and retains existing scrolling behavior. Hide/Show remains available. Proposed minimum and maximum widths must keep both navigation and report workspace usable. Mobile uses a responsive layout; mouse resizing is a desktop website requirement.

Hinglish: Desktop website mein Tree Menu aur report workspace ke beech mouse se drag karne wala divider rahega, jisse menu width resize kar sakte hain. Resize par open tabs, filters, loaded data aur context same rahenge. Report workspace available width ke hisaab se adjust hoga aur scrolling available rahegi. Hide/Show option bhi rahega. Minimum aur maximum width usability ke hisaab se decide karni hai. Mobile ka responsive layout alag rahega; mouse resize desktop website ke liye hai.

हिंदी: डेस्कटॉप वेबसाइट में Tree Menu और रिपोर्ट वर्कस्पेस के बीच माउस से खींचने वाला डिवाइडर होगा, जिससे मेनू की चौड़ाई बदल सकेंगे। चौड़ाई बदलने पर खुली टैब, फ़िल्टर, लोड किया गया डेटा और कॉन्टेक्स्ट वैसे ही रहेंगे। रिपोर्ट वर्कस्पेस उपलब्ध चौड़ाई के हिसाब से बदलेगा और स्क्रॉलिंग उपलब्ध रहेगी। Hide/Show विकल्प भी रहेगा। न्यूनतम और अधिकतम चौड़ाई उपयोग की सुविधा के हिसाब से तय करनी है। मोबाइल का रिस्पॉन्सिव लेआउट अलग होगा; माउस से चौड़ाई बदलना डेस्कटॉप वेबसाइट के लिए है।

Status: Mouse-drag resizing confirmed. State preservation and responsive workspace behavior are proposed design details. User-wise permanent width persistence confirmed below. Default width, minimum/maximum widths and implementation remain pending.

## Permanent User-wise Tree Menu Width — confirmed by Mama

English: Permanently save the last resized desktop Tree Menu width per user and restore it on subsequent login. The Tree Menu remains visible by default after login. Hiding the menu must not overwrite the saved width with zero; showing it restores the saved width. Proposed design: use the separate application database for user-level preferences, retain the same preference across companies, and constrain restored width to usable viewport bounds. No ERP writes.

Hinglish: Desktop Tree Menu ki last resized width har user ke liye permanently save hogi aur dobara Login par restore hogi. Login ke baad Tree Menu default visible rahega. Hide karne se saved width zero nahi hogi; Show par saved width restore hogi. Proposed design: separate Application Database mein user-wise preference save hogi, company change par same width rahegi aur screen ke hisaab se usable limits apply hongi. ERP mein write nahi hoga.

हिंदी: डेस्कटॉप Tree Menu की आखिरी बदली गई चौड़ाई हर यूज़र के लिए स्थायी रूप से सेव होगी और दोबारा Login पर वापस आएगी। Login के बाद Tree Menu डिफ़ॉल्ट रूप से दिखाई देगा। मेनू छिपाने पर सेव की गई चौड़ाई शून्य नहीं होगी; दिखाने पर वही चौड़ाई वापस आएगी। प्रस्तावित डिज़ाइन: अलग Application Database में यूज़र की सेटिंग सेव होगी, कंपनी बदलने पर वही चौड़ाई रहेगी और स्क्रीन के हिसाब से उपयोगी सीमाएँ लागू होंगी। ERP में डेटा नहीं लिखा जाएगा।

Status: Permanent user-wise width persistence confirmed. Separate application storage, company-independent preference and viewport clamping are proposed design details. First-login width, min/max widths, cross-device desktop synchronization and implementation remain pending.

### Admin Dashboard Button in Shell Header — confirmed by Mama

English: Place the Admin Dashboard entry button in the Shell Module header on both website and mobile. Show it only when the user has effective Admin Dashboard permission from the existing ERP SQL Permission View. Hide it automatically when permission is revoked; if the dashboard is open, apply the confirmed live revocation rules, clear monitoring data and return to the authorized normal Shell Module or existing context-selection fallback. Proposed design: shield icon and Admin Dashboard label, responsive header placement, and a return-to-Shell control. Exact return navigation and preservation of report workspace state during ordinary dashboard navigation require confirmation.

Hinglish: Website aur mobile dono mein Admin Dashboard ka button Shell Module ke header mein rahega. Existing ERP SQL Permission View se effective Admin permission hone par hi button dikhega. Permission remove hone par button automatically hide hoga; Dashboard open ho toh confirmed live revocation rules ke hisaab se monitoring data clear karke authorized normal Shell Module ya existing context-selection fallback open hoga. Proposed design: shield icon, Admin Dashboard label, responsive header placement aur Shell par return ka control. Normal Dashboard navigation ke dauran report workspace state preserve karna aur exact return navigation confirm karna baaki hai.

हिंदी: वेबसाइट और मोबाइल दोनों में Admin Dashboard का बटन Shell Module के हेडर में होगा। मौजूदा ERP SQL Permission View से वैध Admin परमिशन होने पर ही बटन दिखेगा। परमिशन हटने पर बटन अपने आप छिपेगा; Dashboard खुला होने पर पहले से मंज़ूर लाइव परमिशन नियम के हिसाब से मॉनिटरिंग डेटा हटाकर अधिकृत सामान्य Shell Module या मौजूदा कॉन्टेक्स्ट सिलेक्शन स्क्रीन खुलेगी। प्रस्तावित डिज़ाइन: शील्ड आइकन, Admin Dashboard लेबल, स्क्रीन के हिसाब से हेडर और Shell पर वापस जाने का कंट्रोल। सामान्य Dashboard नेविगेशन में रिपोर्ट वर्कस्पेस की स्थिति बनाए रखने और वापस जाने का सही नियम तय करना बाकी है।

Status: Header placement on both platforms confirmed. Exact responsive layout, return navigation, workspace preservation and implementation pending.

### Report Workspace Preservation during Admin Dashboard Navigation — confirmed by Mama

English: Opening Admin Dashboard must preserve all existing report tabs, loaded data and filters on website and mobile. Returning to Shell Module resumes the authorized report workspace without requiring another Search solely because of navigation. Proposed state preservation includes selected tab, Live Search text and selected Company/Branch/Outlet/Financial Year. Existing permission revocation, configuration change, logout and inactivity rules take precedence; revoked or invalidated data must never be restored. Exact return control and state management implementation remain pending.

Hinglish: Admin Dashboard open karne par website aur mobile mein sabhi existing report tabs, loaded data aur filters preserve rahenge. Shell Module par wapas aane par authorized report workspace continue hoga; sirf navigation ki wajah se dobara Search nahi karna padega. Proposed state preservation mein selected tab, Live Search text aur selected Company/Branch/Outlet/Financial Year bhi rahenge. Existing permission removal, configuration change, logout aur inactivity rules ki priority rahegi; revoked ya invalidated data restore nahi hoga. Exact return control aur state management implementation pending hain.

हिंदी: Admin Dashboard खोलने पर वेबसाइट और मोबाइल में सभी मौजूदा रिपोर्ट टैब, लोड किया गया डेटा और फ़िल्टर बने रहेंगे। Shell Module पर वापस आने पर अधिकृत रिपोर्ट वर्कस्पेस से काम जारी रहेगा; सिर्फ़ स्क्रीन बदलने की वजह से दोबारा Search नहीं करना पड़ेगा। प्रस्तावित स्थिति में चुना गया टैब, Live Search टेक्स्ट और चुनी गई Company/Branch/Outlet/Financial Year भी बने रहेंगे। पहले से मंज़ूर परमिशन हटाने, कॉन्फ़िगरेशन बदलने, Logout और इनएक्टिविटी के नियम प्राथमिक होंगे; हटाया गया या अमान्य डेटा वापस नहीं आएगा। वापस जाने का कंट्रोल और स्थिति बनाए रखने का इम्प्लीमेंटेशन बाकी है।

Status: Existing report tabs, loaded data and filters preservation confirmed. Selected tab and context restoration are proposed consistent navigation details. Actual implementation pending.

## Screen flow

Login → Company → Branch → Outlet → Year → Shell Module → Report Grid

Designs are concepts, not implemented screens.

### Mobile Communication Audit History · Visible Filters — confirmed by Mama

English: Show enabled filters directly on the mobile screen above the grid. Existing filter configuration and manual Search rules apply. Each enabled filter uses its own full-width row. Place the full-width Search button immediately below the last enabled filter, followed by the results grid. Before the first manual Search, show “Records dekhne ke liye Search dabayein.” in the results area.

Hinglish: Mobile par enabled filters grid ke upar screen par hi dikhenge. Existing filter configuration aur manual Search rules apply honge. Har enabled filter apni full-width row mein dikhega. Last enabled filter ke turant neeche full-width Search button hoga, phir result grid. Pehli manual Search se pehle results area mein “Records dekhne ke liye Search dabayein.” dikhega.

हिंदी: मोबाइल स्क्रीन पर चालू फ़िल्टर ग्रिड के ऊपर दिखेंगे। मौजूदा फ़िल्टर कॉन्फ़िगरेशन और मैन्युअल Search के नियम लागू होंगे। हर चालू फ़िल्टर अपनी पूरी चौड़ाई वाली पंक्ति में दिखेगा। आखिरी चालू फ़िल्टर के ठीक नीचे पूरी चौड़ाई वाला Search बटन होगा, फिर परिणाम ग्रिड। पहली मैन्युअल Search से पहले परिणाम क्षेत्र में “Records dekhne ke liye Search dabayein.” दिखाएँ।

### Mobile Communication Audit History · Zero Results — confirmed by Mama

English: When a successful manual Search returns zero records, show this message in the results area: “Selected filters ke liye koi record nahi mila. Date range ya Company badalkar dobara Search karein.”

Hinglish: Successful manual Search mein koi record na mile toh results area mein upar diya message dikhayein.

हिंदी: सफल मैन्युअल Search में कोई रिकॉर्ड न मिले तो परिणाम क्षेत्र में ऊपर दिया संदेश दिखाएँ।

### Mobile Communication Audit History · Search Loading — confirmed by Mama

English: While manual Search is running, show a loader and “Searching…” on the Search button. Temporarily block repeat taps. Keep previously loaded authorized results visible, subject to current permissions.

Hinglish: Manual Search chalne par Search button par loader aur “Searching…” dikhayein. Is dauran dobara tap band rahe. Purane results current permissions ke hisaab se screen par dikhein.

हिंदी: मैन्युअल Search चलते समय Search बटन पर लोडर और “Searching…” दिखाएँ। इस दौरान दोबारा टैप बंद रखें। पिछले अधिकृत परिणाम मौजूदा अनुमतियों के अनुसार दिखते रहें।

### Mobile Communication Audit History · Search Error — confirmed by Mama

English: If manual Search fails, display “Search poori nahi ho paayi. Dobara Search karein.” directly below the Search button. Re-enable Search and keep previously loaded authorized results visible if available.

Hinglish: Manual Search fail ho toh Search button ke turant neeche “Search poori nahi ho paayi. Dobara Search karein.” dikhayein. Search button dobara active ho aur purane authorized results, agar available hain, dikhte rahein.

हिंदी: मैन्युअल Search असफल हो तो Search बटन के ठीक नीचे यह संदेश दिखाएँ। “Search poori nahi ho paayi. Dobara Search karein.” Search बटन फिर से चालू करें और उपलब्ध पिछले अधिकृत परिणाम दिखाते रहें।

### Mobile Communication Audit History · Scroll to Search Results — confirmed by Mama

English: When a successful manual Search returns records, auto-scroll the mobile screen to the top of the results grid so the first record is visible.

Hinglish: Manual Search successful ho aur records milen toh mobile screen automatically results grid ke top par scroll karegi, taaki pehla record dikhe.

हिंदी: सफल मैन्युअल Search में रिकॉर्ड मिलने पर मोबाइल स्क्रीन अपने आप परिणाम ग्रिड के ऊपर जाएगी, ताकि पहला रिकॉर्ड दिखे।
</content>
</page>
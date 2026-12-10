BRAVEFORCE WEBSITE + ATTENDANCE SOFTWARE
==========================================

इस ZIP में कंपनी की वेबसाइट और Attendance Software का शुरुआती deploy-ready प्रोजेक्ट है।

फोल्डर:
- index.html                  कंपनी वेबसाइट
- assets/style.css            वेबसाइट डिजाइन
- attendance/                 Login और Attendance app
- attendance/config.js        Supabase URL और anon/public key
- supabase/schema.sql         Database और सुरक्षा policies

GITHUB पर अपलोड:
1. ZIP को मोबाइल/कंप्यूटर में Extract करें।
2. Extract किए गए फोल्डर के अंदर की सभी फाइलें और फोल्डर GitHub Repository के ROOT में अपलोड करें।
   ध्यान दें: index.html सीधे repository के root में होना चाहिए, किसी अतिरिक्त folder के अंदर नहीं।
3. GitHub Repository > Settings > Pages > Deploy from a branch > main > /(root) > Save.
4. वेबसाइट: https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/
5. Attendance URL: https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/attendance/

SUPABASE सेटअप:
1. Supabase में नया project बनाएं।
2. SQL Editor खोलकर supabase/schema.sql की पूरी सामग्री Run करें।
3. Project Settings > API से Project URL और anon/public key कॉपी करें।
4. attendance/config.js में PASTE_SUPABASE... की जगह अपनी URL और anon/public key डालें।
5. config.js को GitHub पर फिर से upload/commit करें।
6. Supabase Authentication में public sign-ups बंद रखें।
7. Supabase Authentication > Users में हर कर्मचारी/HR/Supervisor/Admin का account बनाएं।
8. उसी Auth user की UUID लेकर public.profiles में profile row बनाएं। employee_code, full_name, phone, role और site_id भरें।
   Role केवल: admin, hr, supervisor, employee.
9. Sites table में साइट बनाएं और कर्मचारियों के profile में site_id सेट करें।

LOGIN:
Employee ID या registered mobile number + वही Supabase Auth password.
पासवर्ड Supabase Auth में सेट किया जाता है। इस starter version में self-registration नहीं है।

महत्वपूर्ण सीमाएँ और सुरक्षा:
- यह एक starter/MVP package है, production-certified HR/payroll platform नहीं।
- अभी payroll, duty roster, leave workflow, client portal, Excel/PDF reports, supervisor approval, bulk employee import, audit logs और server-side geofence enforcement शामिल नहीं हैं।
- GPS browser से capture होता है; location spoofing रोकने के लिए server-side validation/geofence अभी लागू नहीं है।
- Login identifier lookup RPC ईमेल resolve करता है; public launch से पहले rate-limiting और privacy hardening लगवाएं।
- Supervisor selfie पढ़ने की Storage policy को site scope के साथ और कड़ा करना होगा।
- Attendance फोटो private bucket में रहती है; photo preview/download UI अभी नहीं है।
- सभी roles के production permissions, backups, retention, privacy notice, consent, load testing और security review आवश्यक हैं।
- anon/public key browser में होना सामान्य है; service_role key कभी भी website या config.js में न डालें।
- पहले test accounts और dummy data से पूरा परीक्षण करें। आधिकारिक हाजिरी/वेतन के लिए उपयोग से पहले developer/security review करवाएं।

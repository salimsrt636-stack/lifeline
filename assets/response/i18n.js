// Local UI strings only. No messages, form values or donor details leave the device.
(() => {
  const languages={en:"English",kn:"ಕನ್ನಡ",hi:"हिन्दी",te:"తెలుగు",ur:"اردو"};
  const table=new Map();
  const entries=`Home|ಮುಖಪುಟ|होम|హోమ్|ہوم
Find donors|ದಾನಿಗಳನ್ನು ಹುಡುಕಿ|रक्तदाता खोजें|దాతలను వెతకండి|عطیہ دہندگان تلاش کریں
Smart match|ಸ್ಮಾರ್ಟ್ ಹೊಂದಾಣಿಕೆ|स्मार्ट मिलान|స్మార్ట్ మ్యాచ్|اسمارٹ میچ
Blood requests|ರಕ್ತದ ವಿನಂತಿಗಳು|रक्त अनुरोध|రక్త అభ్యర్థనలు|خون کی درخواستیں
Nearby hospitals|ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗಳು|नज़दीकी अस्पताल|సమీప ఆసుపత్రులు|قریبی ہسپتال
SOS & Tools;Emergency tools;Response centre|ತುರ್ತು ಸಹಾಯ|आपात सहायता|అత్యవసర సహాయం|ہنگامی مدد
Nearby Care|ಹತ್ತಿರದ ಸೇವೆಗಳು|नज़दीकी सेवाएँ|సమీప సేవలు|قریبی خدمات
Contact us|ಸಂಪರ್ಕಿಸಿ|संपर्क करें|సంప్రదించండి|رابطہ کریں
My dashboard;Dashboard|ನನ್ನ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್|मेरा डैशबोर्ड|నా డాష్‌బోర్డ్|میرا ڈیش بورڈ
My profile;Profile|ನನ್ನ ಪ್ರೊಫೈಲ್|मेरी प्रोफ़ाइल|నా ప్రొఫైల్|میرا پروفائل
Settings;Open settings|ಸೆಟ್ಟಿಂಗ್‌ಗಳು|सेटिंग्स|సెట్టింగ్‌లు|ترتیبات
Language|ಭಾಷೆ|भाषा|భాష|زبان
Account|ಖಾತೆ|खाता|ఖాతా|اکاؤنٹ
Appearance|ನೋಟ|दिखावट|రూపం|ظاہری شکل
Dark|ಕತ್ತಲೆ|गहरा|డార్క్|گہرا
Light|ಬೆಳಕು|हल्का|లైట్|روشن
Help & support|ಸಹಾಯ|सहायता|సహాయం|مدد
Donor profile & privacy|ದಾನಿ ವಿವರಗಳು ಮತ್ತು ಗೌಪ್ಯತೆ|दाता प्रोफ़ाइल और गोपनीयता|దాత వివరాలు, గోప్యత|عطیہ دہندہ اور رازداری
Install Lifeline|Lifeline ಸ್ಥಾಪಿಸಿ|Lifeline इंस्टॉल करें|Lifeline ఇన్‌స్టాల్ చేయండి|Lifeline انسٹال کریں
Log in;Sign in|ಲಾಗಿನ್ ಮಾಡಿ|लॉग इन करें|లాగిన్ అవ్వండి|لاگ ان کریں
Log out|ಲಾಗೌಟ್|लॉग आउट|లాగ్ అవుట్|لاگ آؤٹ
Join Lifeline;Create account;Create my account;Create free profile|ಖಾತೆ ತೆರೆಯಿರಿ|खाता बनाएँ|ఖాతా తెరవండి|اکاؤنٹ بنائیں
What would you like to do?|ಏನು ಮಾಡಲು ಬಯಸುತ್ತೀರಿ?|आप क्या करना चाहते हैं?|మీరు ఏం చేయాలనుకుంటున్నారు?|آپ کیا کرنا چاہتے ہیں؟
Explore my dashboard|ನನ್ನ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ನೋಡಿ|मेरा डैशबोर्ड देखें|నా డాష్‌బోర్డ్ చూడండి|میرا ڈیش بورڈ دیکھیں
Donate and request blood|ರಕ್ತದಾನ ಮತ್ತು ರಕ್ತದ ವಿನಂತಿ|रक्तदान और रक्त अनुरोध|రక్తదానం మరియు అభ్యర్థన|خون دینا اور درخواست کرنا
Become a donor;Register as a donor|ರಕ್ತದಾನಿಯಾಗಿ ನೋಂದಾಯಿಸಿ|रक्तदाता बनें|రక్తదాతగా చేరండి|خون عطیہ کریں
Request blood;Need to request blood? Start here →;＋ Post a blood request;Post a Blood Request;Create a blood request|ರಕ್ತಕ್ಕಾಗಿ ವಿನಂತಿಸಿ|रक्त का अनुरोध करें|రక్తం కోరండి|خون کی درخواست کریں
One small act.|ಒಂದು ಸಣ್ಣ ಹೆಜ್ಜೆ.|एक छोटा कदम।|ఒక చిన్న అడుగు.|ایک چھوٹا قدم۔
One more chance.|ಮತ್ತೊಂದು ಅವಕಾಶ.|एक और मौका।|మరో అవకాశం.|ایک اور موقع۔
A community that shows up|ನೆರವಿಗೆ ಬರುವ ಸಮುದಾಯ|मददगार समुदाय|తోడుండే సమాజం|مددگار برادری
Connect blood donors with people who need them. Find nearby volunteers, post a blood request, and keep your donation journey in one place.|ಹತ್ತಿರದ ರಕ್ತದಾನಿಗಳನ್ನು ಹುಡುಕಿ, ರಕ್ತಕ್ಕಾಗಿ ವಿನಂತಿಸಿ ಮತ್ತು ನಿಮ್ಮ ದಾನಗಳ ದಾಖಲೆ ಇಡಿ.|आसपास के रक्तदाता खोजें, रक्त का अनुरोध करें और अपने दान का रिकॉर्ड रखें।|దగ్గరలోని రక్తదాతలను వెతకండి, రక్తం కోరండి, మీ దానాల వివరాలు చూడండి.|قریبی عطیہ دہندگان تلاش کریں، خون کی درخواست کریں اور اپنے عطیات کا ریکارڈ رکھیں۔
Full name|ಪೂರ್ಣ ಹೆಸರು|पूरा नाम|పూర్తి పేరు|پورا نام
Email address|ಇಮೇಲ್ ವಿಳಾಸ|ईमेल पता|ఈమెయిల్ చిరునామా|ای میل پتہ
Email or mobile number|ಇಮೇಲ್ ಅಥವಾ ಮೊಬೈಲ್|ईमेल या मोबाइल|ఈమెయిల్ లేదా మొబైల్|ای میل یا موبائل
Password|ಪಾಸ್‌ವರ್ಡ್|पासवर्ड|పాస్‌వర్డ్|پاس ورڈ
Forgot password?|ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?|पासवर्ड भूल गए?|పాస్‌వర్డ్ మర్చిపోయారా?|پاس ورڈ بھول گئے؟
Reset your password|ಪಾಸ್‌ವರ್ಡ್ ಬದಲಿಸಿ|पासवर्ड रीसेट करें|పాస్‌వర్డ్ మార్చండి|پاس ورڈ بدلیں
Send reset link|ಲಿಂಕ್ ಕಳುಹಿಸಿ|लिंक भेजें|లింక్ పంపండి|لنک بھیجیں
New password|ಹೊಸ ಪಾಸ್‌ವರ್ಡ್|नया पासवर्ड|కొత్త పాస్‌వర్డ్|نیا پاس ورڈ
Update password|ಪಾಸ್‌ವರ್ಡ್ ನವೀಕರಿಸಿ|पासवर्ड बदलें|పాస్‌వర్డ్ మార్చండి|پاس ورڈ تبدیل کریں
Cancel|ರದ್ದುಮಾಡಿ|रद्द करें|రద్దు|منسوخ کریں
Close|ಮುಚ್ಚಿ|बंद करें|మూసివేయండి|بند کریں
Donors near you|ಹತ್ತಿರದ ದಾನಿಗಳು|आसपास के रक्तदाता|దగ్గరలోని దాతలు|قریبی عطیہ دہندگان
Blood group|ರಕ್ತದ ಗುಂಪು|रक्त समूह|రక్త వర్గం|بلڈ گروپ
All blood groups|ಎಲ್ಲ ರಕ್ತದ ಗುಂಪುಗಳು|सभी रक्त समूह|అన్ని రక్త వర్గాలు|تمام بلڈ گروپ
Choose blood group;Select blood group|ರಕ್ತದ ಗುಂಪು ಆಯ್ಕೆಮಾಡಿ|रक्त समूह चुनें|రక్త వర్గం ఎంచుకోండి|بلڈ گروپ منتخب کریں
Availability|ಲಭ್ಯತೆ|उपलब्धता|అందుబాటు|دستیابی
Available to donate;Available|ಲಭ್ಯ|उपलब्ध|అందుబాటులో ఉన్నారు|دستیاب
Not available right now;Not available;Availability paused|ಈಗ ಲಭ್ಯವಿಲ್ಲ|अभी उपलब्ध नहीं|ప్రస్తుతం అందుబాటులో లేరు|فی الحال دستیاب نہیں
Confirm availability|ಲಭ್ಯತೆ ದೃಢೀಕರಿಸಿ|उपलब्धता की पुष्टि करें|అందుబాటు నిర్ధారించండి|دستیابی کی تصدیق کریں
Pause availability|ಲಭ್ಯತೆ ನಿಲ್ಲಿಸಿ|उपलब्धता रोकें|అందుబాటు ఆపండి|دستیابی روکیں
Resume availability|ಮತ್ತೆ ಲಭ್ಯ|फिर उपलब्ध हों|మళ్లీ అందుబాటులో ఉండండి|دوبارہ دستیاب ہوں
Public display name|ಸಾರ್ವಜನಿಕ ಹೆಸರು|सार्वजनिक नाम|బహిరంగ పేరు|عوامی نام
Upload a photo|ಫೋಟೋ ಹಾಕಿ|फ़ोटो डालें|ఫోటో చేర్చండి|تصویر شامل کریں
City / area;City or area|ನಗರ ಅಥವಾ ಪ್ರದೇಶ|शहर या इलाका|నగరం లేదా ప్రాంతం|شہر یا علاقہ
City|ನಗರ|शहर|నగరం|شہر
Contact number|ಸಂಪರ್ಕ ಸಂಖ್ಯೆ|संपर्क नंबर|సంప్రదింపు సంఖ్య|رابطہ نمبر
Short note|ಸಣ್ಣ ಟಿಪ್ಪಣಿ|छोटा संदेश|చిన్న గమనిక|مختصر پیغام
Save donor profile|ದಾನಿ ವಿವರ ಉಳಿಸಿ|दाता प्रोफ़ाइल सहेजें|దాత వివరాలు సేవ్ చేయండి|تفصیل محفوظ کریں
Patient / requester name;Private requester name|ರೋಗಿ ಅಥವಾ ಅರ್ಜಿದಾರರ ಹೆಸರು|मरीज़ या अनुरोधकर्ता का नाम|రోగి లేదా అభ్యర్థి పేరు|مریض یا درخواست گزار کا نام
Blood group needed;Recipient blood group|ಬೇಕಾದ ರಕ್ತದ ಗುಂಪು|ज़रूरी रक्त समूह|కావాల్సిన రక్త వర్గం|مطلوبہ بلڈ گروپ
Hospital / location;Hospital Name / Area;Meeting facility or area|ಆಸ್ಪತ್ರೆ ಅಥವಾ ಸ್ಥಳ|अस्पताल या स्थान|ఆసుపత్రి లేదా ప్రదేశం|ہسپتال یا جگہ
Units;Units needed;Units Required|ಬೇಕಾದ ಯೂನಿಟ್‌ಗಳು|ज़रूरी यूनिट|కావాల్సిన యూనిట్లు|مطلوبہ یونٹس
When is blood needed?;How soon is blood needed?;Needed within|ರಕ್ತ ಯಾವಾಗ ಬೇಕು?|रक्त कब चाहिए?|రక్తం ఎప్పుడు కావాలి?|خون کب چاہیے؟
Requester mobile number;Requester Mobile Number (optional)|ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (ಐಚ್ಛಿಕ)|मोबाइल नंबर (वैकल्पिक)|మొబైల్ (ఐచ్ఛికం)|موبائل نمبر (اختیاری)
Additional details|ಹೆಚ್ಚಿನ ಮಾಹಿತಿ|अतिरिक्त जानकारी|మరిన్ని వివరాలు|مزید تفصیل
Mark as an emergency request;Mark as emergency|ತುರ್ತು ಎಂದು ಗುರುತಿಸಿ|आपात स्थिति चिह्नित करें|అత్యవసరంగా గుర్తించండి|ہنگامی نشان لگائیں
Publish blood request;Publish Request|ವಿನಂತಿ ಪ್ರಕಟಿಸಿ|अनुरोध प्रकाशित करें|అభ్యర్థన ప్రచురించండి|درخواست شائع کریں
Blood Requests & Emergency Support|ರಕ್ತದ ವಿನಂತಿಗಳು ಮತ್ತು ತುರ್ತು ನೆರವು|रक्त अनुरोध और आपात सहायता|రక్త అభ్యర్థనలు మరియు అత్యవసర సహాయం|خون کی درخواستیں اور ہنگامی مدد
Sign in before entering request details.|ವಿವರ ತುಂಬುವ ಮೊದಲು ಲಾಗಿನ್ ಮಾಡಿ.|विवरण भरने से पहले लॉग इन करें।|వివరాలు నమోదు చేసే ముందు లాగిన్ అవ్వండి.|تفصیلات درج کرنے سے پہلے لاگ ان کریں۔
Browse open requests;View all open requests;All Blood Requests|ಎಲ್ಲಾ ವಿನಂತಿಗಳು|सभी अनुरोध|అన్ని అభ్యర్థనలు|تمام درخواستیں
Share request|ವಿನಂತಿ ಹಂಚಿ|अनुरोध साझा करें|అభ్యర్థన పంచుకోండి|درخواست شیئر کریں
WhatsApp card|WhatsApp ಕಾರ್ಡ್|WhatsApp कार्ड|WhatsApp కార్డు|WhatsApp کارڈ
Download card|ಕಾರ್ಡ್ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ|कार्ड डाउनलोड करें|కార్డు డౌన్‌లోడ్|کارڈ ڈاؤن لوڈ کریں
Share image|ಚಿತ್ರ ಹಂಚಿ|चित्र साझा करें|చిత్రం పంచుకోండి|تصویر شیئر کریں
Find potential donor matches|ಸಂಭಾವ್ಯ ದಾನಿಗಳನ್ನು ಹುಡುಕಿ|संभावित रक्तदाता खोजें|సంభావ్య దాతలను వెతకండి|ممکنہ عطیہ دہندگان تلاش کریں
Find matches;Match|ಹೊಂದಾಣಿಕೆ ಹುಡುಕಿ|मिलान खोजें|సరిపోలికలు|مطابقت تلاش کریں
⌖ Use my location;⌖ Find near me|ನನ್ನ ಸ್ಥಳ ಬಳಸಿ|मेरी जगह का उपयोग करें|నా స్థానం వాడండి|میرا مقام استعمال کریں
Hospitals & blood banks nearby;Nearby Hospitals & Blood Banks|ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗಳು ಮತ್ತು ರಕ್ತನಿಧಿಗಳು|नज़दीकी अस्पताल और ब्लड बैंक|దగ్గరలోని ఆసుపత్రులు, రక్తనిధులు|قریبی ہسپتال اور بلڈ بینک
Or search from a city or town|ನಗರದಿಂದ ಹುಡುಕಿ|शहर से खोजें|నగరం ద్వారా వెతకండి|شہر سے تلاش کریں
Find city|ನಗರ ಹುಡುಕಿ|शहर खोजें|నగరం వెతకండి|شہر تلاش کریں
Call|ಕರೆ ಮಾಡಿ|कॉल करें|కాల్ చేయండి|کال کریں
Get directions|ದಾರಿ ನೋಡಿ|रास्ता देखें|దారి చూడండి|راستہ دیکھیں
Find number|ಸಂಖ್ಯೆ ಹುಡುಕಿ|नंबर खोजें|నంబర్ కనుగొనండి|نمبر تلاش کریں
Blood banks within 15 km|15 ಕಿಮೀ ಒಳಗಿನ ರಕ್ತನಿಧಿಗಳು|15 किमी में ब्लड बैंक|15 కి.మీ. లోపు రక్తనిధులు|15 کلومیٹر میں بلڈ بینک
Hospitals within 15 km|15 ಕಿಮೀ ಒಳಗಿನ ಆಸ್ಪತ್ರೆಗಳು|15 किमी में अस्पताल|15 కి.మీ. లోపు ఆసుపత్రులు|15 کلومیٹر میں ہسپتال
My requests;Manage my requests;Manage my blood requests|ನನ್ನ ವಿನಂತಿಗಳು|मेरे अनुरोध|నా అభ్యర్థనలు|میری درخواستیں
My offers|ನನ್ನ ಕೊಡುಗೆಗಳು|मेरे प्रस्ताव|నా ఆఫర్లు|میری پیشکشیں
Donations|ದಾನಗಳು|दान|దానాలు|عطیات
Offers made|ಕೊಡುಗೆಗಳು|दिए प्रस्ताव|ఆఫర్లు|پیشکشیں
Open requests|ತೆರೆದ ವಿನಂತಿಗಳು|खुले अनुरोध|తెరిచిన అభ్యర్థనలు|کھلی درخواستیں
Unread|ಓದಿಲ್ಲ|अपठित|చదవనివి|ان پڑھے
Donation history|ರಕ್ತದಾನ ಇತಿಹಾಸ|दान का इतिहास|దానాల చరిత్ర|عطیات کا ریکارڈ
Donation date|ದಾನದ ದಿನಾಂಕ|दान की तारीख|దానం తేదీ|عطیہ کی تاریخ
Hospital or blood bank|ಆಸ್ಪತ್ರೆ ಅಥವಾ ರಕ್ತನಿಧಿ|अस्पताल या ब्लड बैंक|ఆసుపత్రి లేదా రక్తనిధి|ہسپتال یا بلڈ بینک
Save donation|ದಾನ ದಾಖಲಿಸಿ|दान सहेजें|దానం నమోదు చేయండి|عطیہ محفوظ کریں
Notifications|ಸೂಚನೆಗಳು|सूचनाएँ|నోటిఫికేషన్లు|اطلاعات
Mark all read|ಎಲ್ಲವನ್ನೂ ಓದಿದೆ ಎಂದು ಗುರುತಿಸಿ|सभी को पढ़ा चिह्नित करें|అన్నీ చదివినట్లు గుర్తించండి|سب پڑھے ہوئے کریں
Enable device alerts|ಸೂಚನೆಗಳನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿ|सूचनाएँ चालू करें|నోటిఫికేషన్లు ప్రారంభించండి|اطلاعات فعال کریں
Disable device alerts|ಸೂಚನೆಗಳನ್ನು ನಿಲ್ಲಿಸಿ|सूचनाएँ बंद करें|నోటిఫికేషన్లు ఆపండి|اطلاعات بند کریں
Enable alerts while open|ತೆರೆದಾಗ ಸೂಚನೆ ಪಡೆಯಿರಿ|खुला होने पर सूचनाएँ पाएँ|తెరిచినప్పుడు నోటిఫికేషన్లు|کھلے رہنے پر اطلاعات
Recent activity|ಇತ್ತೀಚಿನ ಚಟುವಟಿಕೆ|हाल की गतिविधि|ఇటీవలి కార్యకలాపాలు|حالیہ سرگرمی
Refresh|ನವೀಕರಿಸಿ|रीफ़्रेश|తాజా సమాచారం|تازہ کریں
Manage|ನಿರ್ವಹಿಸಿ|प्रबंधित करें|నిర్వహించండి|انتظام کریں
Accept|ಸ್ವೀಕರಿಸಿ|स्वीकारें|అంగీకరించండి|قبول کریں
Reject|ನಿರಾಕರಿಸಿ|अस्वीकारें|తిరస్కరించండి|مسترد کریں
Send|ಕಳುಹಿಸಿ|भेजें|పంపండి|بھیجیں
Chat;Private chat|ಸಂದೇಶ|चैट|చాట్|چیٹ
SOS request;Request urgent help|ತುರ್ತು ವಿನಂತಿ|आपात अनुरोध|అత్యవసర అభ్యర్థన|ہنگامی درخواست
Live map;Map|ನಕ್ಷೆ|नक्शा|మ్యాప్|نقشہ
Demand;Blood demand|ಬೇಡಿಕೆ|मांग|డిమాండ్|طلب
Journey|ಪ್ರಯಾಣ|यात्रा|ప్రయాణం|سفر
Assistant|ಸಹಾಯಕ|सहायक|సహాయకం|معاون
Review & send SOS|ಪರಿಶೀಲಿಸಿ ಮತ್ತು SOS ಕಳುಹಿಸಿ|जाँचें और SOS भेजें|సరిచూసి SOS పంపండి|دیکھ کر SOS بھیجیں
Me|ನಾನು|मैं|నేను|میں
FAQs;Frequently asked questions|ಸಾಮಾನ್ಯ ಪ್ರಶ್ನೆಗಳು|आम सवाल|తరచూ అడిగే ప్రశ్నలు|عام سوالات
Search|ಹುಡುಕಿ|खोजें|వెతకండి|تلاش کریں
Admin dashboard|ನಿರ್ವಾಹಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್|प्रशासक डैशबोर्ड|నిర్వాహక డాష్‌బోర్డ్|منتظم کا ڈیش بورڈ
Reported content|ವರದಿಯಾದ ವಿಷಯ|रिपोर्ट की गई सामग्री|నివేదించిన సమాచారం|رپورٹ کردہ مواد
Try again|ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ|फिर कोशिश करें|మళ్లీ ప్రయత్నించండి|دوبارہ کوشش کریں
You’re offline|ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕವಿಲ್ಲ|आप ऑफ़लाइन हैं|మీరు ఆఫ్‌లైన్‌లో ఉన్నారు|آپ آف لائن ہیں`;
  for(const row of entries.split("\n")){
    const [names,...values]=row.split("|");
    for(const name of names.split(";"))table.set(name.toLowerCase(),values);
  }
  let language="en";
  try{language=localStorage.getItem("lifeline-language")||"en";}catch{}
  if(!Object.hasOwn(languages,language))language="en";
  const originals=new WeakMap();
  const controls=[];
  function translate(value){
    const index=Object.keys(languages).indexOf(language)-1;
    if(index<0)return value;
    const key=value.trim().replace(/\s+/g," ").toLowerCase();
    const exact=table.get(key)?.[index];
    if(exact)return value.replace(value.trim(),exact);
    const hours=key.match(/^within (\d+) hours?$/);
    if(hours)return hours[1]+[" ಗಂಟೆಗಳ ಒಳಗೆ"," घंटे के भीतर"," గంటల్లో"," گھنٹوں کے اندر"][index];
    return value.replace(/^Notifications (\(\d+\))$/,table.get("notifications")[index]+" $1");
  }
  const skip="script,style,textarea,svg,canvas,[translate=no],.donor-name,.donor-location,.donor-note,.facility-card h3,.facility-card p,#placeChoices,#messages,.dash-row strong,.dash-row p,.request-card h3,.request-card p,.profile-row strong,.profile-name,.request-details,#examples";
  function localize(text){
    const parent=text.parentElement;
    if(!parent||!text.data.trim()||parent.closest(skip))return;
    if(parent.matches("option")&&!parent.hasAttribute("value"))return;
    if(!parent.closest("button,a,label,h1,h2,h3,summary,option,.hero-text,.eyebrow,.field-label,.settings-option-copy,.settings-section-title,#requestGate,.modal-kicker,#authIdentifierLabel,.donor-status,.dash-caption,.settings-content strong"))return;
    let source=originals.get(text);
    if(!source||source.output!==text.data)source={value:text.data};
    source.output=translate(source.value);
    originals.set(text,source);
    if(text.data!==source.output)text.data=source.output;
  }
  function walk(node){
    if(node.nodeType===3){localize(node);return;}
    if(node.nodeType!==1)return;
    const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
    while(walker.nextNode())localize(walker.currentNode);
  }
  function apply(){
    document.documentElement.lang=language;
    document.documentElement.dir=language==="ur"?"rtl":"ltr";
    controls.forEach(control=>control.value=language);
    walk(document.body);
  }
  function selector(target){
    if(target.dataset.languageSelector==="true")return;
    target.dataset.languageSelector="true";
    const label=document.createElement("label");
    label.className="language-choice";
    label.append("Language");
    const select=document.createElement("select");
    for(const [code,name] of Object.entries(languages))select.add(new Option(name,code));
    select.setAttribute("translate","no");
    select.setAttribute("aria-label","Language");
    select.onchange=()=>{
      language=select.value;
      try{localStorage.setItem("lifeline-language",language);}catch{}
      apply();
    };
    label.append(select);
    target.after(label);
    controls.push(select);
  }
  function addSelectors(node=document.body){
    if(node.nodeType!==1)return;
    const targets=".settings-top,#home .hero-copy .eyebrow,.offline-card header";
    if(node.matches(targets))selector(node);
    node.querySelectorAll(targets).forEach(selector);
  }
  document.addEventListener("DOMContentLoaded",()=>{
    addSelectors();
    apply();
    new MutationObserver(changes=>{
      for(const change of changes){
        if(change.type==="characterData")localize(change.target);
        else change.addedNodes.forEach(node=>{
          walk(node);
          addSelectors(node);
        });
      }
    }).observe(document.body,{subtree:true,childList:true,characterData:true});
  });
})();


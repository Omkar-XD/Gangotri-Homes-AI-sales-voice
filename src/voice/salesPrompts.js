"use strict";

function getLangKey(languageCode = "en-IN") {
  const s = String(languageCode || "en-IN").toLowerCase();
  if (s.startsWith("hi")) return "hi";
  if (s.startsWith("mr")) return "mr";
  return "en";
}

const SALES_PROMPTS = Object.freeze({
  greeting: {
    en: () =>
      "Hello! Welcome to Gangotree Homes. I am the AI sales assistant. How may I help you find your ideal property today?",
    hi: () =>
      "नमस्ते! गंगोत्री होम्स में आपका स्वागत है। मैं आपकी सेल्स असिस्टेंट हूँ। आज मैं आपकी प्रॉपर्टी से जुड़ी किस प्रकार मदद कर सकती हूँ?",
    mr: () =>
      "नमस्कार! गंगोत्री होम्समध्ये आपले स्वागत आहे. मी आपली सेल्स असिस्टंट आहे. आज मी आपल्याला योग्य प्रॉपर्टी शोधण्यासाठी कशी मदत करू शकते?",
  },
  pricing_unavailable: {
    en: () =>
      "I do not have an officially approved price list to share right now. I can arrange a callback from our sales team with the latest official cost sheet.",
    hi: () =>
      "मेरे पास अभी आधिकारिक रूप से स्वीकृत मूल्य सूची उपलब्ध नहीं है। मैं हमारी सेल्स टीम से कॉल-बैक की व्यवस्था कर सकती हूँ ताकि वे आपको सटीक जानकारी दे सकें।",
    mr: () =>
      "माझ्याकडे सध्या अधिकृतरीत्या मंजूर किंमत यादी उपलब्ध नाही. अचूक किंमतीसाठी मी आमच्या सेल्स टीमकडून तुम्हाला कॉल-बॅक लावून देऊ शकते.",
  },
  inventory_unknown: {
    en: () =>
      "I cannot confirm live unit availability right now. Would you like me to connect you with our sales team or schedule a site visit?",
    hi: () =>
      "मैं अभी लाइव यूनिट उपलब्धता की पुष्टि नहीं कर सकती। क्या मैं आपको हमारी सेल्स टीम से जोड़ दूँ या साइट विज़िट शेड्यूल करूँ?",
    mr: () =>
      "मी सध्या थेट युनिट उपलब्धतेची खात्री देऊ शकत नाही. मी तुम्हाला आमच्या सेल्स टीमशी जोडून देऊ की साइट व्हिजिट बुक करू?",
  },
  rera_disclaimer: {
    en: () =>
      "I can share the RERA number published by Gangotree Homes, though I have not verified it directly on MahaRERA. Our sales team can provide the official certificate.",
    hi: () =>
      "मैं गंगोत्री होम्स द्वारा प्रकाशित RERA नंबर साझा कर सकती हूँ, लेकिन मैंने इसे MahaRERA पर सीधे सत्यापित नहीं किया है। हमारी सेल्स टीम आधिकारिक प्रमाणपत्र दे सकती है।",
    mr: () =>
      "मी गंगोत्री होम्सने प्रकाशित केलेला RERA क्रमांक सांगू शकते, परंतु मी तो MahaRERA वर थेट तपासलेला नाही. आमची सेल्स टीम अधिकृत प्रमाणपत्र देऊ शकते.",
  },
  handoff_created: {
    en: () =>
      "I have noted your request and arranged for a Gangotree Homes sales representative to call you back shortly.",
    hi: () =>
      "मैंने आपका अनुरोध दर्ज कर लिया है। गंगोत्री होम्स की सेल्स टीम के प्रतिनिधि जल्द ही आपसे संपर्क करेंगे।",
    mr: () =>
      "मी तुमची विनंती नोंदवली आहे. गंगोत्री होम्सच्या सेल्स टीमचे प्रतिनिधी लवकरच तुम्हाला कॉल करतील.",
  },
  provider_fallback: {
    en: () =>
      "I am having a brief technical issue right now. Please share your phone number or preferred time, and our sales team will call you back.",
    hi: () =>
      "अभी थोड़ी तकनीकी समस्या आ रही है। कृपया अपना फोन नंबर या सुविधाजनक समय बताएं, हमारी सेल्स टीम आपसे संपर्क करेगी।",
    mr: () =>
      "सध्या थोडी तांत्रिक अडचण येत आहे. कृपया तुमचा फोन नंबर किंवा सोयीची वेळ सांगा, आमची सेल्स टीम तुम्हाला कॉल करेल.",
  },
});

function getSalesPrompt(key, languageCode = "en-IN") {
  const entry = SALES_PROMPTS[key];
  if (!entry) return "";
  const lang = getLangKey(languageCode);
  return (entry[lang] || entry.en)();
}

module.exports = {
  getLangKey,
  SALES_PROMPTS,
  getSalesPrompt,
};

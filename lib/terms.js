'use strict';
// Shared vocabulary: term codes, translations (hi, fr, de, es, it) and scan keywords.
// Translations are a short fixed glossary. A medical translator must review them before real use.
const T = (function () {
  var ALLERGENS = [
    { c: "PEN", en: "Penicillin", hi: "पेनिसिलिन", fr: "Pénicilline", de: "Penicillin", es: "Penicilina", it: "Penicillina", w: ["penicillin", "amoxicillin"] },
    { c: "SUL", en: "Sulfa drugs", hi: "सल्फा दवाएं", fr: "Sulfamides", de: "Sulfonamide", es: "Sulfamidas", it: "Sulfamidici", w: ["sulfa", "sulpha", "sulfonamide", "sulphonamide"] },
    { c: "LAT", en: "Latex", hi: "लेटेक्स", fr: "Latex", de: "Latex", es: "Látex", it: "Lattice", w: ["latex"] },
    { c: "NSA", en: "Aspirin / NSAIDs", hi: "एस्पिरिन / एनएसएआईडी", fr: "Aspirine / AINS", de: "Aspirin / NSAR", es: "Aspirina / AINE", it: "Aspirina / FANS", w: ["nsaid", "ibuprofen", "aspirin", "diclofenac"] },
    { c: "IOD", en: "Iodine contrast", hi: "आयोडीन कंट्रास्ट", fr: "Produit de contraste iodé", de: "Jodhaltiges Kontrastmittel", es: "Contraste yodado", it: "Mezzo di contrasto iodato", w: ["iodine", "contrast"] },
    { c: "PNT", en: "Peanuts", hi: "मूंगफली", fr: "Arachides", de: "Erdnüsse", es: "Cacahuetes", it: "Arachidi", w: ["peanut", "groundnut"] }
  ];
  var REACTIONS = [
    { c: "ANA", en: "Anaphylaxis", hi: "एनाफिलैक्सिस (गंभीर एलर्जी)", fr: "Anaphylaxie", de: "Anaphylaxie", es: "Anafilaxia", it: "Anafilassi", w: /anaphyla/, s: 3 },
    { c: "ANG", en: "Swelling of face or throat", hi: "चेहरे या गले में सूजन", fr: "Gonflement du visage ou de la gorge", de: "Schwellung von Gesicht oder Rachen", es: "Hinchazón de cara o garganta", it: "Gonfiore di viso o gola", w: /swelling|angioedema|throat/, s: 3 },
    { c: "BRN", en: "Wheeze / bronchospasm", hi: "सांस में घरघराहट", fr: "Bronchospasme", de: "Atemnot / Bronchospasmus", es: "Sibilancias / broncoespasmo", it: "Respiro sibilante / broncospasmo", w: /wheez|bronchospasm|breathless|shortness of breath/, s: 2 },
    { c: "RSH", en: "Rash / hives", hi: "चकत्ते / पित्ती", fr: "Éruption / urticaire", de: "Hautausschlag / Nesselsucht", es: "Erupción / urticaria", it: "Eruzione cutanea / orticaria", w: /rash|hives|urticaria|itch/, s: 2 },
    { c: "GIT", en: "Vomiting / diarrhoea", hi: "उल्टी / दस्त", fr: "Vomissements / diarrhée", de: "Erbrechen / Durchfall", es: "Vómitos / diarrea", it: "Vomito / diarrea", w: /vomit|diarrh/, s: 1 },
    { c: "UNK", en: "Reaction not recorded", hi: "प्रतिक्रिया दर्ज नहीं", fr: "Réaction non précisée", de: "Reaktion nicht angegeben", es: "Reacción no registrada", it: "Reazione non indicata", w: null, s: 2 }
  ];
  var SURGERIES = [
    { c: "APP", en: "Appendectomy", hi: "अपेंडिक्स की सर्जरी", fr: "Appendicectomie", de: "Blinddarmentfernung", es: "Apendicectomía", it: "Appendicectomia", w: ["appendectomy", "appendicectomy"] },
    { c: "CSN", en: "Caesarean section", hi: "सिजेरियन", fr: "Césarienne", de: "Kaiserschnitt", es: "Cesárea", it: "Taglio cesareo", w: ["caesarean", "cesarean", "c-section"] },
    { c: "CHL", en: "Gallbladder removal", hi: "पित्ताशय की सर्जरी", fr: "Cholécystectomie", de: "Gallenblasenentfernung", es: "Extirpación de la vesícula biliar", it: "Asportazione della colecisti", w: ["cholecystectomy", "gallbladder"] },
    { c: "KNR", en: "Knee replacement", hi: "घुटना प्रत्यारोपण", fr: "Prothèse de genou", de: "Kniegelenkersatz", es: "Prótesis de rodilla", it: "Protesi di ginocchio", w: ["knee replacement", "knee arthroplasty"] },
    { c: "THY", en: "Thyroid surgery", hi: "थायरॉइड सर्जरी", fr: "Thyroïdectomie", de: "Schilddrüsenoperation", es: "Cirugía de tiroides", it: "Intervento alla tiroide", w: ["thyroidectomy", "thyroid surgery"] },
    { c: "HRN", en: "Hernia repair", hi: "हर्निया की सर्जरी", fr: "Cure de hernie", de: "Hernienoperation", es: "Reparación de hernia", it: "Riparazione di ernia", w: ["hernia"] }
  ];
  var IMPLANTS = [
    { c: "PMK", en: "Pacemaker", hi: "पेसमेकर", fr: "Stimulateur cardiaque", de: "Herzschrittmacher", es: "Marcapasos", it: "Pacemaker", w: ["pacemaker"] },
    { c: "STN", en: "Coronary stent", hi: "कोरोनरी स्टेंट", fr: "Stent coronarien", de: "Koronarstent", es: "Stent coronario", it: "Stent coronarico", w: ["stent"] },
    { c: "JNT", en: "Joint implant", hi: "जोड़ प्रत्यारोपण", fr: "Implant articulaire", de: "Gelenkimplantat", es: "Implante articular", it: "Protesi articolare", w: ["hip replacement", "joint implant", "joint replacement"] }
  ];
  var CONDITIONS = [
    { c: "DM2", en: "Type 2 diabetes", hi: "टाइप 2 मधुमेह", fr: "Diabète de type 2", de: "Diabetes Typ 2", es: "Diabetes tipo 2", it: "Diabete di tipo 2", w: ["diabetes", "type 2 dm"] },
    { c: "HTN", en: "Hypertension", hi: "उच्च रक्तचाप", fr: "Hypertension", de: "Bluthochdruck", es: "Hipertensión", it: "Ipertensione", w: ["hypertension", "high blood pressure"] },
    { c: "ASM", en: "Asthma", hi: "दमा", fr: "Asthme", de: "Asthma", es: "Asma", it: "Asma", w: ["asthma"] },
    { c: "CAD", en: "Coronary artery disease", hi: "हृदय धमनी रोग", fr: "Maladie coronarienne", de: "Koronare Herzkrankheit", es: "Enfermedad coronaria", it: "Malattia coronarica", w: ["coronary artery disease"] },
    { c: "EPI", en: "Epilepsy", hi: "मिर्गी", fr: "Épilepsie", de: "Epilepsie", es: "Epilepsia", it: "Epilessia", w: ["epilepsy", "seizure disorder"] }
  ];
  var MEDS = [
    { c: "WAR", en: "Warfarin", w: ["warfarin"] }, { c: "CLP", en: "Clopidogrel 75 mg", w: ["clopidogrel"] }, { c: "ASP", en: "Aspirin 75 mg", w: ["aspirin", "ecosprin"] },
    { c: "INS", en: "Insulin", w: ["insulin"] }, { c: "MET", en: "Metformin", w: ["metformin"] }, { c: "AML", en: "Amlodipine", w: ["amlodipine"] },
    { c: "ATV", en: "Atorvastatin", w: ["atorvastatin"] }, { c: "SAL", en: "Salbutamol inhaler", w: ["salbutamol", "albuterol"] }
  ];
  var THIN = ["WAR", "CLP", "ASP"];
  var LANGS = [["hi", "Hindi"], ["fr", "French"], ["de", "German"], ["es", "Spanish"], ["it", "Italian"], ["en", "English only"]];
  var LANGNAME = { hi: "हिन्दी", fr: "Français", de: "Deutsch", es: "Español", it: "Italiano", en: "English" };
  var L = {
    title: { hi: "आपातकालीन सारांश", fr: "RÉSUMÉ D'URGENCE", de: "NOTFALLÜBERSICHT", es: "RESUMEN DE EMERGENCIA", it: "RIEPILOGO DI EMERGENZA" },
    blood: { hi: "रक्त समूह", fr: "GROUPE SANGUIN", de: "BLUTGRUPPE", es: "GRUPO SANGUÍNEO", it: "GRUPPO SANGUIGNO" },
    fSevere: { hi: "गंभीर एलर्जी", fr: "Allergie grave", de: "Schwere Allergie", es: "Alergia grave", it: "Allergia grave" },
    fMed: { hi: "दवा", fr: "Médicament", de: "Medikament", es: "Medicamento", it: "Farmaco" },
    fDev: { hi: "प्रत्यारोपित उपकरण", fr: "Dispositif implanté", de: "Implantat", es: "Dispositivo implantado", it: "Dispositivo impiantato" },
    fCond: { hi: "स्थिति", fr: "Maladie", de: "Erkrankung", es: "Enfermedad", it: "Condizione" },
    thin: { hi: "रक्त पतला करने की दवा लेते हैं", fr: "Sous anticoagulants", de: "Nimmt Blutverdünner", es: "Toma anticoagulantes", it: "Assume anticoagulanti" },
    insulin: { hi: "इंसुलिन लेते हैं", fr: "Sous insuline", de: "Nimmt Insulin", es: "Usa insulina", it: "Usa insulina" },
    allergies: { hi: "एलर्जी और प्रतिक्रियाएं", fr: "Allergies et réactions", de: "Allergien und Reaktionen", es: "Alergias y reacciones", it: "Allergie e reazioni" },
    sub: { hi: "पदार्थ", fr: "Substance", de: "Substanz", es: "Sustancia", it: "Sostanza" },
    react: { hi: "प्रतिक्रिया", fr: "Réaction", de: "Reaktion", es: "Reacción", it: "Reazione" },
    sev: { hi: "गंभीरता", fr: "Gravité", de: "Schweregrad", es: "Gravedad", it: "Gravità" },
    surg: { hi: "पिछली सर्जरी", fr: "Opérations passées", de: "Frühere Operationen", es: "Cirugías previas", it: "Interventi precedenti" },
    impl: { hi: "इम्प्लांट और उपकरण", fr: "Implants et dispositifs", de: "Implantate und Geräte", es: "Implantes y dispositivos", it: "Impianti e dispositivi" },
    meds: { hi: "वर्तमान दवाएं", fr: "Médicaments actuels", de: "Aktuelle Medikamente", es: "Medicamentos actuales", it: "Farmaci attuali" },
    cond: { hi: "रोग / स्थितियां", fr: "Pathologies", de: "Erkrankungen", es: "Enfermedades", it: "Patologie" },
    cont: { hi: "आपातकालीन संपर्क", fr: "Contacts d'urgence", de: "Notfallkontakte", es: "Contactos de emergencia", it: "Contatti di emergenza" },
    s3: { hi: "गंभीर", fr: "GRAVE", de: "SCHWER", es: "GRAVE", it: "GRAVE" },
    s2: { hi: "मध्यम", fr: "MODÉRÉE", de: "MITTEL", es: "MODERADA", it: "MODERATA" },
    s1: { hi: "हल्की", fr: "LÉGÈRE", de: "LEICHT", es: "LEVE", it: "LIEVE" },
    none: { hi: "इस पास पर कुछ दर्ज नहीं", fr: "Rien d'enregistré", de: "Nichts erfasst", es: "Nada registrado", it: "Nulla registrato" }
  };
  var GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
  var SEVS = [[3, "Severe"], [2, "Moderate"], [1, "Mild"]];

  return { ALLERGENS: ALLERGENS, REACTIONS: REACTIONS, SURGERIES: SURGERIES, IMPLANTS: IMPLANTS, CONDITIONS: CONDITIONS, MEDS: MEDS, THIN: THIN, GROUPS: GROUPS, SEVS: SEVS, LANGS: LANGS, LANGNAME: LANGNAME, L: L };
})();

// Copy for the browser: keywords (w) are used only on the server.
function publicTerms() {
  const strip = (list) => list.map((x) => { const o = Object.assign({}, x); delete o.w; return o; });
  return {
    ALLERGENS: strip(T.ALLERGENS), REACTIONS: strip(T.REACTIONS), SURGERIES: strip(T.SURGERIES), IMPLANTS: strip(T.IMPLANTS),
    CONDITIONS: strip(T.CONDITIONS), MEDS: strip(T.MEDS), THIN: T.THIN, GROUPS: T.GROUPS, SEVS: T.SEVS, LANGS: T.LANGS, LANGNAME: T.LANGNAME, L: T.L
  };
}
module.exports = Object.assign({}, T, { publicTerms });

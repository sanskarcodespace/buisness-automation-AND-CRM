// Each row is one concept. Keep distinct facts (start/end, price/time) separate.
const concepts = [
  "start starts starting begin begins beginning commence commences shuru shuroo shuruaat shuruwat शुरू शुरु शुरुआत आरंभ आरम्भ प्रारंभ स्टार्ट",
  "end ends finish finishes conclude concludes khatam khatm samapt समाप्त खत्म ख़त्म अंत",
  "workshop workshops karyashala कार्यशाला वर्कशॉप वर्कशाप",
  "class classes kaksha कक्षा क्लास",
  "session sessions satra सत्र सेशन",
  "open opens opening khulte khulenge khula khuli khulata खुलते खुलेंगे खुला खुली khulta khulti khulega khulegi khulne खुलता खुलती खुलेगी खुलेगा खुलने ओपन",
  "close closes closing shuts shut bandh band बंद बन्द क्लोज",
  "hours timings timing time samay samaya waqt vakt समय वक्त टाइम टाइमिंग टाइमिंग्स घंटे समयसारणी शेड्यूल",
  "cost costs price prices fee fees charge charges shulk daam dam keemat kimat paisa पैसे कीमत दाम शुल्क फीस फ़ीस प्राइस चार्ज",
  "delivery deliver shipping ship डिलीवरी डिलिवरी शिपिंग डाक",
  "return returns wapsi vapasi wapas वापसी वापस रिटर्न",
  "refund refunds रिफंड रिफ़ंड",
  "policy policies niyam niti नीति नियम पॉलिसी",
  "day days din दिन दिनों",
  "weekday weekdays workingdays workdays कार्यदिवस कार्यदिवसों वीकडेज वीकडेज़",
  "weekend weekends सप्ताहांत वीकेंड वीकेंड्स",
  "studio studios स्टूडियो स्टुडियो",
  "market बाजार बाज़ार मार्केट",
  "cafe café कैफे कैफ़े",
  "duration length avadhi अवधि",
  "location address venue situated located pata jagah sthan whereabouts पता स्थान जगह एड्रेस अड्रेस लोकेशन स्थित किधर कहाँ कहां kahan kahaan kaha kidhar",
  "store shop dukaan dukan दुकान स्टोर",
  "library pustakalaya पुस्तकालय लाइब्रेरी",
  "museum sangrahalaya संग्रहालय म्यूजियम",
  "parking park पार्किंग",
  "clinic क्लिनिक",
  "course courses कोर्स पाठ्यक्रम",
  "membership sadasyata सदस्यता मेंबरशिप",
  "monthly mahine मासिक महीने",
  "available availability uplabdh उपलब्ध उपलब्धता",
  "free muft nishulk मुफ्त मुफ़्त निशुल्क फ्री",
  "ticket tickets टिकट",
  "entry entrance admission pravesh प्रवेश एंट्री",
  "registration register panjikaran पंजीकरण रजिस्ट्रेशन",
  "documents papers dastavez दस्तावेज दस्तावेज़ कागज",
  "required needed necessary zaruri जरूरी आवश्यक चाहिए",
  "warranty वारंटी गारंटी",
  "product products utpad उत्पाद प्रोडक्ट",
  "office karyalay कार्यालय ऑफिस",
  "sunday ravivar रविवार संडे",
  "saturday shanivar शनिवार सैटरडे",
  "monday somvar सोमवार मंडे",
  "tuesday mangalvar मंगलवार ट्यूजडे",
  "wednesday budhvar बुधवार वेडनेसडे",
  "thursday guruvar गुरुवार थर्सडे",
  "friday shukravar शुक्रवार फ्राइडे",
].map((row) => [...new Set(row.normalize("NFKC").split(" "))]);
const dictionary = new Map(
  concepts.flatMap((group) => group.map((word) => [word, group] as const)),
);
const grammar = new Set(
  "will would should shall did at from be much many kab ho hoga hogi honge hota hoti hote hain h kabse ko se par tak mein pe bajey bje liye kitna kitni kitne lagta lagti lagenge kis baje bataiye bataye bataen kripya कब को से पर तक लिए कितने कितना कितनी होगा होगी होंगे होता होती होते हो किस बजे कृपया बताओ बताएँ बताएं लगता लगती लगेंगे".split(
    " ",
  ),
);
const where = /\b(where|kahan|kahaan|kaha|kidhar)\b|कहाँ|कहां|किधर/iu;
const when =
  /\b(when|kab|time|timings?|hours|baje|bajey|bje)\b|कब|समय|बजे|टाइम/iu;
const price = /\bhow much\b|\bkitn[ia]\b|कितन[ाी]/iu;
const letters: Record<string, string> = {
  अ: "a",
  आ: "a",
  इ: "i",
  ई: "i",
  उ: "u",
  ऊ: "u",
  ए: "e",
  ऐ: "ai",
  ओ: "o",
  औ: "au",
  ऑ: "o",
  "ा": "a",
  "ि": "i",
  "ी": "i",
  "ु": "u",
  "ू": "u",
  "े": "e",
  "ै": "ai",
  "ो": "o",
  "ौ": "au",
  "ॉ": "o",
  "ं": "n",
  "ँ": "n",
  "्": "",
  "़": "",
  क: "k",
  ख: "kh",
  ग: "g",
  घ: "gh",
  च: "ch",
  छ: "chh",
  ज: "j",
  झ: "jh",
  ट: "t",
  ठ: "th",
  ड: "d",
  ढ: "dh",
  त: "t",
  थ: "th",
  द: "d",
  ध: "dh",
  न: "n",
  ण: "n",
  प: "p",
  फ: "f",
  ब: "b",
  भ: "bh",
  म: "m",
  य: "y",
  र: "r",
  ल: "l",
  व: "v",
  श: "sh",
  ष: "sh",
  स: "s",
  ह: "h",
};
// Conservative phonetic comparison only across scripts, with another matched concept.
function phonetic(word: string) {
  const normalized = word.replaceAll("ज़", "z").replaceAll("फ़", "f");
  return Array.from(normalized, (c, i) => {
    const implicit = /[क-ह]/u.test(c) && /[क-ह]/u.test(normalized[i + 1] ?? "");
    return (letters[c] ?? c) + (implicit ? "a" : "");
  })
    .join("")
    .replace(/ay$/, "e")
    .replace(/iy([ao])/g, "i$1")
    .replace(/^([^aeiou]+)i(?=[^aeiou]+e$)/, "$1e")
    .replace(/ph/g, "f")
    .replace(/ch|ck|c(?=[aou])/g, "k")
    .replace(/w/g, "v")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/aa/g, "a");
}
const schedules = [
  ...dictionary.get("hours")!,
  ...dictionary.get("open")!,
  ...dictionary.get("close")!,
];
export function matchPlan(text: string, words: string[]) {
  const asksWhere = where.test(text);
  const asksWhen = when.test(text);
  const normalized = words.filter(
    (word, i) =>
      !(word === "business" && words[i + 1] === "hours") &&
      !(
        (asksWhere || asksWhen) &&
        ["main", "mai"].includes(word) &&
        dictionary.get(words[i - 1])?.[0] === "weekday"
      ),
  );
  const tokens = normalized
    .filter((w) => !grammar.has(w) && !where.test(w))
    .map((w) => dictionary.get(w) ?? [w]);
  // An explicit location question provides a semantic anchor even for names alone.
  if (
    asksWhere &&
    tokens.length &&
    !tokens.some((g) => g.length > 1) &&
    /[\u0900-\u097f]/.test(text)
  )
    tokens.push(dictionary.get("location")!);
  const businessHours =
    words.some((w) =>
      ["hours", "timing", "timings", "टाइमिंग", "टाइमिंग्स", "समय"].includes(w),
    ) && !tokens.some((g) => g[0] === "duration");
  // Generic hours may be stated as opens or closes. A specific request must keep its direction.
  // In "what time does X begin", time describes the question, not an extra subject.
  const groups = tokens.some((g) =>
    ["start", "end", "open", "close"].includes(g[0]),
  )
    ? tokens.filter((g) => g[0] !== "hours")
    : tokens.map((g) => (businessHours && g[0] === "hours" ? schedules : g));
  const known = groups.filter((g) => g.length > 1);
  const asksPrice =
    price.test(text) &&
    !groups.some((g) => ["duration", "day", "hours"].includes(g[0])) &&
    !asksWhen;
  const has = (terms: string[], key: string) =>
    terms.some((t) => dictionary.get(t)?.[0] === key);
  return {
    groups,
    known,
    matches(terms: string[], source: string) {
      if (asksWhere && !where.test(source) && !has(terms, "location"))
        return false;
      if (
        asksWhen &&
        !when.test(source) &&
        !has(terms, "hours") &&
        !has(terms, "day") &&
        !/\d\s*(?:am|pm|बजे)|\d:\d\d/i.test(source)
      )
        return false;
      if (
        asksPrice &&
        !has(terms, "cost") &&
        !/₹|\b(?:INR|rupees)\b|रुपये/i.test(source)
      )
        return false;
      return groups.every(
        (group) =>
          group.some((w) => terms.includes(w)) ||
          (known.length > 0 &&
            group.length === 1 &&
            phonetic(group[0]).length >= 4 &&
            terms.some(
              (t) =>
                /[\u0900-\u097f]/.test(t) !==
                  /[\u0900-\u097f]/.test(group[0]) &&
                phonetic(t) === phonetic(group[0]),
            )),
      );
    },
  };
}

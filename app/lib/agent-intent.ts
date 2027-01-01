import type { Operation } from "./agent-model";

// Match conversational transfers without treating bank or file transfers as handoffs.
const transfer =
  /\btransfer\s+(?:me|us|(?:(?:my|this|the)\s+)?(?:chat|conversation))\b|\b(?:be|get)\s+transferred\b|\btransfer\s+(?:(?:mat|nahin?|nhi|na)\s+)?(?:kar\w*|kij\w*|chahiye)\b|^(?:please )?(?:no |don['’]?t |do not |mat )?transfers?(?: please)?$|ट्रां?सफ[़]?र\s+(?:(?:मत|नहीं|नही|ना|न)\s+)?(?:कर|कीज|चाह)|ट्रां?सफ[़]?र$/iu;

const intents: [Operation, RegExp][] = [
  [
    "Assign",
    /\b(humans?|person|representative|agent|insaa?n|aadmi|handoff)\b|इंसान|इन्सान|मानव|प्रतिनिधि|एजेंट|(?:talk|speak|connect|transfer).{0,18}\bteam\b|टीम से बात|team se baat/iu,
  ],
  ["Summary", /summari|summary|सारांश/i],
  ["Workflow", /workflow|automation/i],
  ["Follow-up", /follow.?up|remind|याद दिला|फॉलो.?अप|रिमाइंड|yaad dila/i],
  [
    "Appointment",
    /\b(book(ing)?|appointments?|visits?|meeting)\b|बुक|मुलाकात|अप[ॉा]?इं?टमे(?:ंट|न्ट)|विजिट/i,
  ],
  ["Update", /\b(update|edit|change my|badal)\b|बदल|अपडेट/i],
  ["Qualify", /budget|buy|purchase|qualify|खरीद|बजट|khare?e?i?d/i],
  [
    "Capture",
    /contact me|interested|संपर्क|सम्पर्क|details|save my|जानकारी दर्ज|sampark|contact (?:nahi |mat )?karo/i,
  ],
];
const refusal =
  /\b(no|not|never|neither|won[’']?t|without|avoid|don['’]?t|doesn['’]?t|wouldn['’]?t|nahin?|nahi+|nhi|mat|na)\b|नहीं|नही|बिना|(?:^|\s)(?:मत|ना|न)(?=\s|$)/i;
const cancel =
  /\b(cancel(lation)?|stop|withdraw|revoke|radd?|band karo)\b|रद्द|कैंसल|बंद कर/i;
const uncertain =
  /\b(maybe|perhaps|unsure|not sure|might|possibly|if|or|ya|shayad|agar|pata nahi)\b|शायद|अगर|पता नहीं| या /i;
const information =
  /^(?:what|when|where|how (?:do|can|to|much)|is there|are there|कब|कैसे|kaise|kab)\s/i;

export function interpret(text: string, handoff: string) {
  const requests = new Set<Operation>(),
    declined = new Set<Operation>(),
    queries: string[] = [];
  let cancelled = false,
    ambiguous = false;
  const phrases = handoff
    .toLowerCase()
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const clauses = text
    .replace(/^(?:no|nahi|नहीं),\s*(?=i (?:want|need)|mujhe|मुझे)/i, "")
    .replace(
      /(transfer me|human|agent|person|insaan|nahi karni hai|नहीं करनी है)\s+(?=what |when |where |how |please tell |क्या )/giu,
      "$1,",
    )
    .split(
      /[.!?।;,\n]+|\b(?:but|instead|however|lekin|magar|par|just tell me|bas batao)\b|लेकिन|मगर|परंतु|\s+(?:and|aur|और)\s+(?=(?:please|i |can |do |don't|what|when|where|how|tell|mujhe|मुझे|बताइए|क्या))/iu,
    );
  for (const part of clauses) {
    const s = part.trim();
    if (!s) continue;
    const found = intents.filter(([, re]) => re.test(s)).map(([op]) => op);
    if (
      (transfer.test(s) || phrases.some((k) => s.toLowerCase().includes(k))) &&
      !found.includes("Assign")
    )
      found.unshift("Assign");
    const negative = refusal.test(s),
      stop = cancel.test(s);
    if (
      (uncertain.test(s) && found.length) ||
      (negative && stop) ||
      /\bnot (?:only|just)|\bdon['’]?t .{0,18}\bnot\b/i.test(s)
    ) {
      ambiguous = true;
      continue;
    }
    if (stop) {
      cancelled = true;
      for (const op of found) declined.add(op);
      continue;
    }
    if (!found.length) {
      if (negative && /^(no|no thanks|nahi|नहीं|मत करो|don't|do not)$/i.test(s))
        declined.add("Assign");
      else queries.push(s);
      continue;
    }
    if (negative) {
      for (const op of found) declined.add(op);
      continue;
    }
    if (
      information.test(s) ||
      /^(?:human|agent|appointment|follow.?up|contact|budget|insaan|इंसान|बुकिंग)$/i.test(
        s,
      )
    ) {
      queries.push(s);
      ambiguous = true;
      continue;
    }
    if (
      found.length > 1 &&
      found[0] === "Assign" &&
      /\b(and|aur)\b| और /i.test(s)
    )
      ambiguous = true;
    requests.add(found[0]);
  }
  const [op] = requests;
  if (requests.size > 1 || declined.has(op) || (cancelled && op))
    ambiguous = true;
  return {
    op,
    noHuman: declined.has("Assign"),
    ambiguous,
    cancelled,
    refused: declined.size > 0,
    query: queries.join(" "),
  };
}

export const replies = {
  English: {
    review:
      "This action needs confirmation. I haven’t transferred the chat or made changes.",
    refuse: "Understood. I’ll skip that request. What else can I help with?",
    cancel:
      "I haven’t scheduled anything new or changed an existing record. What would you like to cancel?",
    clarify:
      "Could you clarify what you’d like me to do? I haven’t taken any action.",
  },
  Hindi: {
    review:
      "इस काम के लिए पुष्टि चाहिए। चैट ट्रांसफर नहीं हुई है और कोई बदलाव नहीं हुआ है।",
    refuse: "ठीक है, मैं वह काम नहीं करूँगा। और क्या मदद चाहिए?",
    cancel: "कोई बदलाव नहीं हुआ है। आप क्या रद्द करना चाहते हैं?",
    clarify: "कृपया बताइए कि आप क्या चाहते हैं। अभी कोई कार्रवाई नहीं हुई है।",
  },
  Hinglish: {
    review:
      "Iske liye confirmation chahiye. Chat transfer nahi hui aur koi change nahi hua.",
    refuse: "Theek hai, main woh nahi karunga. Aur kya help chahiye?",
    cancel: "Koi change nahi hua. Aap kya cancel karna chahte hain?",
    clarify:
      "Please bataiye aap kya chahte hain. Abhi koi action nahi liya hai.",
  },
};

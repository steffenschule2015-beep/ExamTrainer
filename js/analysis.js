const sectionPatterns = {
  topic: [/thema[:\s-]+(.{8,120})/i, /fachaufgabe[:\s-]+(.{8,120})/i],
  context: [/(betrieb|unternehmen|abteilung|ausbildungsbetrieb|filiale|verwaltung|praxis)/i],
  situation: [/(ausgangssituation|anlass|problem|ist-situation|bedarf|auftrag|beschwerde)/i],
  goals: [/(ziel|zielsetzung|soll|erreichen|verbessern|optimieren|kundenbindung|termingerecht)/i],
  steps: [/(arbeitsschritt|vorgehensweise|durchführung|zunächst|anschließend|danach|abschließend|prozess)/i],
  methods: [/(methode|hilfsmittel|material|vorlage|software|excel|erp|informationsquelle|checkliste|formular)/i],
  results: [/(ergebnis|resultat|auswertung|nutzen|erfolg|kontrolle|wirkung|kennzahl)/i],
  reflection: [/(reflexion|bewertung|fazit|verbesserung|lernerfahrung|anders machen|rückblick|übertragbar)/i],
  ihk: [/(wahlqualifikation|ihk|verordnung|kundenorientiert|serviceorientiert|wirtschaftlich|rechtlich|ökologisch)/i]
};

const labelMap = {
  topic: "Thema",
  context: "Betrieblicher Kontext",
  situation: "Ausgangssituation",
  goals: "Zielsetzung",
  steps: "Arbeitsschritte",
  methods: "Methoden, Materialien, Hilfsmittel",
  results: "Ergebnisse",
  reflection: "Reflexion/Bewertung",
  ihk: "Bezug zu IHK-Anforderungen"
};

const firstPersonPattern = /\b(ich|meine|mein|mir|mich|selbst|eigenständig|persönlich)\b/i;

export function analyzeReport(text, qualification) {
  const normalized = normalize(text);
  const sentences = splitSentences(normalized);
  const sections = Object.entries(sectionPatterns).map(([key, patterns]) => {
    const matches = sentences.filter((sentence) => patterns.some((pattern) => pattern.test(sentence))).slice(0, 3);
    const topicMatch = key === "topic" ? findTopic(normalized, patterns) : "";
    const content = topicMatch || matches.join(" ");
    return {
      key,
      label: labelMap[key],
      content: content || "Nicht eindeutig erkannt.",
      found: Boolean(content)
    };
  });

  const qualificationHits = qualification.terms.filter((term) => normalized.toLowerCase().includes(term.toLowerCase()));
  const skillHits = qualification.skills.filter((skill) => hasRelatedWords(normalized, skill)).slice(0, 4);
  const wordCount = normalized.split(/\s+/).filter(Boolean).length;
  const selfReference = firstPersonPattern.test(normalized);
  const foundCount = sections.filter((section) => section.found).length;
  const readiness = Math.min(
    100,
    Math.round((foundCount / sections.length) * 72 + Math.min(qualificationHits.length, 4) * 5 + (selfReference ? 8 : 0))
  );

  return {
    rawText: normalized,
    wordCount,
    sections,
    readiness,
    qualificationHits,
    skillHits,
    selfReference,
    warnings: buildWarnings({ wordCount, sections, qualificationHits, selfReference })
  };
}

export function normalize(text) {
  return text
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function findTopic(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      return trimSentence(match[1]);
    }
  }
  return trimSentence(text.split("\n").find((line) => line.trim().length > 12 && line.trim().length < 140) || "");
}

function splitSentences(text) {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => trimSentence(sentence))
    .filter((sentence) => sentence.length > 24);
}

function trimSentence(sentence) {
  return sentence.replace(/\s+/g, " ").trim().slice(0, 260);
}

function hasRelatedWords(text, skill) {
  const haystack = text.toLowerCase();
  const words = skill
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length > 6);
  return words.some((word) => haystack.includes(word));
}

function buildWarnings({ wordCount, sections, qualificationHits, selfReference }) {
  const warnings = [];

  if (wordCount < 450) {
    warnings.push("Der gelesene Text ist relativ kurz. Prüfe, ob der vollständige Report erkannt wurde.");
  }

  for (const section of sections) {
    if (!section.found && ["situation", "goals", "steps", "results", "reflection"].includes(section.key)) {
      warnings.push(`${section.label} wurde nicht eindeutig erkannt.`);
    }
  }

  if (qualificationHits.length === 0) {
    warnings.push("Es wurden noch keine typischen Fachbegriffe der gewählten Wahlqualifikation erkannt.");
  }

  if (!selfReference) {
    warnings.push("Die persönliche Eigenleistung ist sprachlich noch nicht deutlich erkennbar.");
  }

  return warnings.slice(0, 6);
}

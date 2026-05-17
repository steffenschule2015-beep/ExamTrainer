import { phases } from "./data.js";

const independenceQuestions = [
  "Welche konkrete Aufgabe haben Sie persönlich übernommen?",
  "Warum haben Sie sich genau für diese Vorgehensweise entschieden?",
  "Welche Alternative hätten Sie gehabt und warum haben Sie sie verworfen?",
  "Welche Unterlagen oder Informationen haben Sie dafür verwendet?",
  "Wie sah die Situation im Betrieb konkret aus?",
  "Was würden Sie heute anders machen?"
];

const questionTemplates = {
  planning: [
    "Beschreiben Sie bitte die Ausgangssituation Ihrer Fachaufgabe. Woran haben Sie erkannt, dass hier Handlungsbedarf bestand?",
    "Welche Ziele haben Sie für Ihre Fachaufgabe festgelegt und woran wollten Sie den Erfolg messen?",
    "Wie haben Sie Ihre Arbeitsschritte geplant und welche Reihenfolge war dabei besonders wichtig?",
    "Warum passte Ihre Planung zur Wahlqualifikation „{qualification}“?"
  ],
  execution: [
    "Welche konkreten Arbeitsschritte haben Sie selbst durchgeführt?",
    "An welcher Stelle mussten Sie während der Bearbeitung eine Entscheidung treffen?",
    "Welche Hilfsmittel, Programme, Unterlagen oder Informationsquellen haben Sie eingesetzt?",
    "Welche Schwierigkeit ist aufgetreten und wie haben Sie diese gelöst?"
  ],
  conditions: [
    "Welche rechtlichen, organisatorischen oder wirtschaftlichen Rahmenbedingungen mussten Sie beachten?",
    "Wie war Ihre Fachaufgabe in die betrieblichen Abläufe eingebunden?",
    "Mit welchen Personen oder Abteilungen mussten Sie kommunizieren und wie haben Sie die Zusammenarbeit dokumentiert?",
    "Welche Fachbegriffe oder Anforderungen aus der Wahlqualifikation „{qualification}“ wurden in Ihrer Aufgabe besonders relevant?"
  ],
  evaluation: [
    "Wie haben Sie kontrolliert, ob Ihr Ergebnis brauchbar und wirtschaftlich sinnvoll war?",
    "Wie bewerten Sie Ihr eigenes Vorgehen im Rückblick?",
    "Welche Verbesserungsmöglichkeit würden Sie für eine erneute Durchführung ableiten?",
    "Was haben Sie persönlich aus dieser Fachaufgabe gelernt und wo könnten Sie das Wissen erneut anwenden?"
  ]
};

export function buildQuestionQueue(analysis, qualification) {
  const topic = getSectionContent(analysis, "topic");
  const queue = phases.flatMap((phase) => {
    const templates = questionTemplates[phase.id];
    return templates.map((template, index) => ({
      phaseId: phase.id,
      phaseTitle: phase.title,
      type: getType(index),
      text: enrichQuestion(template, qualification.title, topic)
    }));
  });

  const insertionPoints = [2, 6, 10, 14, 16, 18];
  independenceQuestions.forEach((text, index) => {
    queue.splice(Math.min(insertionPoints[index], queue.length), 0, {
      phaseId: phases[Math.min(Math.floor(index / 2), phases.length - 1)].id,
      phaseTitle: phases[Math.min(Math.floor(index / 2), phases.length - 1)].title,
      type: "Eigenständigkeit",
      text
    });
  });

  return queue.slice(0, 14);
}

export function evaluateAnswer(answer, question, qualification) {
  const normalized = answer.toLowerCase();
  const words = normalized.split(/\s+/).filter(Boolean);
  const mentionedTerms = qualification.terms.filter((term) => normalized.includes(term.toLowerCase()));
  const hasExample = /\b(zum beispiel|konkret|in meinem betrieb|bei uns|anschließend|dadurch|weil|deshalb)\b/i.test(answer);
  const hasReflection = /\b(verbessern|anders|gelernt|rückblick|vorteil|nachteil|alternative|kontrolle|erfolg)\b/i.test(answer);
  const hasSelf = /\b(ich|meine aufgabe|persönlich|selbst|eigenständig|übernommen)\b/i.test(answer);

  const strengths = [];
  const tips = [];
  let score = 35;

  if (words.length >= 45) {
    score += 18;
    strengths.push("Die Antwort ist ausführlich genug, um Nachfragen zu ermöglichen.");
  } else {
    tips.push("Antworte etwas vollständiger: Situation, eigenes Handeln, Begründung und Ergebnis.");
  }

  if (mentionedTerms.length > 0) {
    score += 14;
    strengths.push(`Du nutzt passende Fachbegriffe: ${mentionedTerms.slice(0, 3).join(", ")}.`);
  } else {
    tips.push("Baue mindestens einen passenden Fachbegriff aus der Wahlqualifikation ein.");
  }

  if (hasExample) {
    score += 12;
    strengths.push("Die Antwort wirkt betriebsnah, weil du konkret begründest.");
  } else {
    tips.push("Mache die Antwort betrieblicher: Wer war beteiligt, welche Unterlage, welcher Ablauf?");
  }

  if (hasSelf) {
    score += 12;
    strengths.push("Deine persönliche Eigenleistung wird erkennbar.");
  } else {
    tips.push("Formuliere klarer, welchen Teil du persönlich übernommen hast.");
  }

  if (question.phaseId === "evaluation" || question.type === "Eigenständigkeit") {
    if (hasReflection) {
      score += 12;
      strengths.push("Du reflektierst dein Vorgehen und zeigst Lernfortschritt.");
    } else {
      tips.push("Ergänze eine kurze Bewertung: Was war gut, was würdest du ändern?");
    }
  }

  return {
    score: Math.min(100, score),
    strengths: strengths.slice(0, 3),
    tips: tips.slice(0, 3),
    summary: buildShortFeedback(strengths, tips)
  };
}

export function buildFinalFeedback(history, analysis, qualification) {
  const answered = history.filter((entry) => entry.answer);
  const average = answered.length
    ? Math.round(answered.reduce((sum, entry) => sum + entry.feedback.score, 0) / answered.length)
    : 0;

  const phaseScores = phases.map((phase) => {
    const items = answered.filter((entry) => entry.question.phaseId === phase.id);
    const score = items.length ? Math.round(items.reduce((sum, entry) => sum + entry.feedback.score, 0) / items.length) : 0;
    return { ...phase, score };
  });

  const allStrengths = answered.flatMap((entry) => entry.feedback.strengths);
  const allTips = answered.flatMap((entry) => entry.feedback.tips);
  const termUse = qualification.terms.filter((term) =>
    answered.some((entry) => entry.answer.toLowerCase().includes(term.toLowerCase()))
  );

  return {
    average,
    phaseScores,
    strengths: unique([
      ...allStrengths,
      analysis.selfReference ? "Die persönliche Rolle ist im Report grundsätzlich angelegt." : ""
    ]).slice(0, 5),
    weaknesses: unique([...analysis.warnings, ...allTips]).slice(0, 6),
    termUse,
    tips: [
      "Nutze die Struktur Situation, Ziel, Vorgehen, Ergebnis und Reflexion.",
      "Begründe Entscheidungen mit betrieblichen Rahmenbedingungen, nicht nur mit Ablaufbeschreibungen.",
      "Bereite zwei Alternativen und eine konkrete Verbesserungsidee vor.",
      "Nenne eigene Tätigkeiten klar in der Ich-Form, ohne den Report auswendig aufzusagen."
    ]
  };
}

function buildShortFeedback(strengths, tips) {
  if (strengths.length && tips.length) {
    return `${strengths[0]} Als nächstes solltest du darauf achten: ${tips[0]}`;
  }
  if (strengths.length) {
    return `${strengths[0]} Das ist eine solide Prüfungsantwort; ergänze bei Bedarf noch ein konkretes Beispiel.`;
  }
  return tips[0] || "Bleibe konkret, fachlich und beziehe dich klar auf deine eigene Tätigkeit.";
}

function getSectionContent(analysis, key) {
  return analysis.sections.find((section) => section.key === key)?.content || "";
}

function enrichQuestion(template, qualification, topic) {
  const withQualification = template.replace("{qualification}", qualification);
  if (topic && template.includes("Ausgangssituation")) {
    return `${withQualification} Beziehen Sie sich dabei auf Ihr Thema: ${topic}`;
  }
  return withQualification;
}

function getType(index) {
  return ["Verständnisfrage", "Fachfrage", "Transferfrage", "Reflexionsfrage"][index] || "Nachfrage";
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

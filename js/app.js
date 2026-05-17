import { qualifications, phases, ihkScale } from "./data.js";
import { readReportFile } from "./fileReaders.js";
import { analyzeReport } from "./analysis.js";
import { buildFinalFeedback, buildQuestionQueue, evaluateAnswer } from "./conversation.js";

const state = {
  selectedQualification: qualifications[0],
  file: null,
  reportText: "",
  analysis: null,
  questions: [],
  currentIndex: 0,
  history: []
};

const elements = {
  qualificationSelect: document.querySelector("#qualificationSelect"),
  qualificationDetails: document.querySelector("#qualificationDetails"),
  phaseList: document.querySelector("#phaseList"),
  reportFile: document.querySelector("#reportFile"),
  fileStatus: document.querySelector("#fileStatus"),
  setupForm: document.querySelector("#setupForm"),
  analysisSection: document.querySelector("#analysisSection"),
  analysisGrid: document.querySelector("#analysisGrid"),
  readinessCard: document.querySelector("#readinessCard"),
  startConversationButton: document.querySelector("#startConversationButton"),
  conversationSection: document.querySelector("#conversationSection"),
  chatWindow: document.querySelector("#chatWindow"),
  answerForm: document.querySelector("#answerForm"),
  answerInput: document.querySelector("#answerInput"),
  questionCounter: document.querySelector("#questionCounter"),
  currentPhaseBadge: document.querySelector("#currentPhaseBadge"),
  finishConversationButton: document.querySelector("#finishConversationButton"),
  feedbackSection: document.querySelector("#feedbackSection"),
  finalFeedback: document.querySelector("#finalFeedback"),
  restartButton: document.querySelector("#restartButton")
};

init();

function init() {
  renderQualificationOptions();
  renderQualificationDetails();
  renderPhaseList();
  bindEvents();
}

function bindEvents() {
  elements.qualificationSelect.addEventListener("change", () => {
    state.selectedQualification = qualifications.find((item) => item.id === elements.qualificationSelect.value);
    renderQualificationDetails();
  });

  elements.reportFile.addEventListener("change", (event) => {
    state.file = event.target.files?.[0] || null;
    elements.fileStatus.textContent = state.file
      ? `${state.file.name} ausgewählt. Bereit zur Analyse.`
      : "Noch kein Report geladen.";
  });

  elements.setupForm.addEventListener("submit", handleAnalyze);
  elements.startConversationButton.addEventListener("click", startConversation);
  elements.answerForm.addEventListener("submit", handleAnswer);
  elements.finishConversationButton.addEventListener("click", finishConversation);
  elements.restartButton.addEventListener("click", resetTrainer);
}

function renderQualificationOptions() {
  elements.qualificationSelect.innerHTML = qualifications
    .map((qualification) => `<option value="${qualification.id}">${qualification.title}</option>`)
    .join("");
}

function renderQualificationDetails() {
  const qualification = state.selectedQualification;
  elements.qualificationDetails.innerHTML = `
    <div>
      <strong>${qualification.title}</strong>
      <small>${qualification.regulation}</small>
    </div>
    <div>
      <strong>Themenbereiche</strong>
      <div class="tag-list">${qualification.topics.map((topic) => `<span class="tag">${topic}</span>`).join("")}</div>
    </div>
  `;
}

function renderPhaseList() {
  elements.phaseList.innerHTML = phases
    .map(
      (phase, index) => `
        <article class="phase-card">
          <h3>Phase ${index + 1}: ${phase.title}</h3>
          <p>${phase.rubric}</p>
          <div class="tag-list">${phase.focus.map((item) => `<span class="tag">${item}</span>`).join("")}</div>
        </article>
      `
    )
    .join("");
}

async function handleAnalyze(event) {
  event.preventDefault();
  setBusy(true, "Report wird gelesen und analysiert ...");

  try {
    state.reportText = await readReportFile(state.file);
    state.analysis = analyzeReport(state.reportText, state.selectedQualification);
    renderAnalysis();
    elements.analysisSection.classList.remove("is-hidden");
    elements.analysisSection.scrollIntoView({ behavior: "smooth", block: "start" });
    elements.fileStatus.textContent = `${state.file.name} wurde gelesen (${state.analysis.wordCount} Wörter erkannt).`;
  } catch (error) {
    elements.fileStatus.textContent = error.message;
  } finally {
    setBusy(false);
  }
}

function renderAnalysis() {
  const cards = state.analysis.sections
    .map((section) => {
      const className = section.found ? "analysis-card is-strong" : "analysis-card is-warning";
      return `
        <article class="${className}">
          <h3>${section.label}</h3>
          <p>${section.content}</p>
        </article>
      `;
    })
    .join("");

  const qualificationHits = state.analysis.qualificationHits.length
    ? state.analysis.qualificationHits.map((term) => `<span class="tag">${term}</span>`).join("")
    : `<span class="tag">Noch keine erkannt</span>`;

  elements.analysisGrid.innerHTML = `
    ${cards}
    <article class="analysis-card">
      <h3>Fachbegriffe zur Wahlqualifikation</h3>
      <div class="tag-list">${qualificationHits}</div>
    </article>
    <article class="analysis-card ${state.analysis.selfReference ? "is-strong" : "is-warning"}">
      <h3>Eigenständigkeit</h3>
      <p>${
        state.analysis.selfReference
          ? "Im Report sind Hinweise auf persönliche Eigenleistung erkennbar."
          : "Im Report ist die persönliche Eigenleistung noch nicht deutlich erkennbar."
      }</p>
    </article>
  `;

  elements.readinessCard.innerHTML = `
    <strong>Vorbereitungsindikator: ${state.analysis.readiness}%</strong>
    <div class="meter" aria-hidden="true"><span style="width: ${state.analysis.readiness}%"></span></div>
    <p>${buildReadinessText(state.analysis.readiness)}</p>
    ${renderWarnings(state.analysis.warnings)}
  `;
}

function buildReadinessText(readiness) {
  if (readiness >= 78) {
    return "Der Report bietet eine gute Grundlage. Im Gespräch kommt es nun auf Begründungen, Fachsprache und Reflexion an.";
  }
  if (readiness >= 55) {
    return "Der Report ist brauchbar erkennbar. Achte im Gespräch besonders auf fehlende Punkte und konkrete Beispiele.";
  }
  return "Die App erkennt noch deutliche Lücken. Das Training hilft dir, diese Punkte gezielt vorzubereiten.";
}

function renderWarnings(warnings) {
  if (!warnings.length) {
    return "";
  }
  return `<div class="tag-list">${warnings.map((warning) => `<span class="tag">${warning}</span>`).join("")}</div>`;
}

function startConversation() {
  state.questions = buildQuestionQueue(state.analysis, state.selectedQualification);
  state.currentIndex = 0;
  state.history = [];
  elements.chatWindow.innerHTML = "";
  elements.feedbackSection.classList.add("is-hidden");
  elements.conversationSection.classList.remove("is-hidden");
  askCurrentQuestion();
  elements.conversationSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function askCurrentQuestion() {
  if (state.currentIndex >= state.questions.length) {
    finishConversation();
    return;
  }

  const question = state.questions[state.currentIndex];
  elements.questionCounter.textContent = `Frage ${state.currentIndex + 1} von ${state.questions.length}`;
  elements.currentPhaseBadge.textContent = question.phaseTitle;
  addMessage("examiner", `${question.text}`, `${question.phaseTitle} · ${question.type}`);
  elements.answerInput.value = "";
  elements.answerInput.focus();
}

function handleAnswer(event) {
  event.preventDefault();
  const answer = elements.answerInput.value.trim();
  if (!answer) {
    return;
  }

  const question = state.questions[state.currentIndex];
  const feedback = evaluateAnswer(answer, question, state.selectedQualification);
  state.history.push({ question, answer, feedback });

  addMessage("student", answer, "Deine Antwort");
  addMessage("feedback", feedback.summary, `Kurze Rückmeldung · ${feedback.score}%`);

  state.currentIndex += 1;
  if (state.currentIndex >= state.questions.length) {
    finishConversation();
  } else {
    window.setTimeout(askCurrentQuestion, 450);
  }
}

function addMessage(type, text, label) {
  const message = document.createElement("article");
  message.className = `message ${type}`;
  message.innerHTML = `<span class="message-label">${label}</span><div>${escapeHtml(text)}</div>`;
  elements.chatWindow.append(message);
  elements.chatWindow.scrollTop = elements.chatWindow.scrollHeight;
}

function finishConversation() {
  if (!state.history.length) {
    addMessage("feedback", "Beantworte mindestens eine Frage, damit eine Auswertung entstehen kann.", "Hinweis");
    return;
  }

  const feedback = buildFinalFeedback(state.history, state.analysis, state.selectedQualification);
  renderFinalFeedback(feedback);
  elements.feedbackSection.classList.remove("is-hidden");
  elements.feedbackSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderFinalFeedback(feedback) {
  elements.finalFeedback.innerHTML = `
    <div class="feedback-grid">
      <article class="feedback-card">
        <h3>Gesamteindruck</h3>
        <p>Deine Antworten erreichen im Training durchschnittlich ${feedback.average}%. Die IHK-Skala reicht von „trifft in besonderem Maße zu“ bis „trifft nicht zu“.</p>
        <div class="tag-list">${ihkScale.map((item) => `<span class="tag">${item.grade}: ${item.points}</span>`).join("")}</div>
      </article>
      <article class="feedback-card">
        <h3>Phasen des Reports</h3>
        <div class="phase-score">
          ${feedback.phaseScores
            .map(
              (phase) => `
                <div class="phase-score-row">
                  <strong>${phase.title}</strong>
                  <div class="mini-meter"><span style="width: ${phase.score}%"></span></div>
                  <span>${phase.score}%</span>
                </div>
              `
            )
            .join("")}
        </div>
      </article>
      <article class="feedback-card">
        <h3>Stärken</h3>
        ${renderList(feedback.strengths.length ? feedback.strengths : ["Du hast das Gespräch begonnen und erste fachliche Bezüge hergestellt."])}
      </article>
      <article class="feedback-card">
        <h3>Lücken und Verbesserungen</h3>
        ${renderList(feedback.weaknesses.length ? feedback.weaknesses : ["Vertiefe deine Antworten mit konkreten betrieblichen Beispielen."])}
      </article>
      <article class="feedback-card">
        <h3>Fachbegriffe</h3>
        <p>${
          feedback.termUse.length
            ? `Verwendete Fachbegriffe: ${feedback.termUse.join(", ")}.`
            : "Verwende im nächsten Durchlauf bewusst Fachbegriffe aus der Wahlqualifikation."
        }</p>
      </article>
      <article class="feedback-card">
        <h3>Konkrete Prüfungstipps</h3>
        ${renderList(feedback.tips)}
      </article>
    </div>
  `;
}

function renderList(items) {
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function resetTrainer() {
  state.reportText = "";
  state.analysis = null;
  state.questions = [];
  state.currentIndex = 0;
  state.history = [];
  elements.reportFile.value = "";
  elements.fileStatus.textContent = "Noch kein Report geladen.";
  elements.analysisSection.classList.add("is-hidden");
  elements.conversationSection.classList.add("is-hidden");
  elements.feedbackSection.classList.add("is-hidden");
  elements.chatWindow.innerHTML = "";
  elements.setupForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

function setBusy(isBusy, message = "") {
  const button = elements.setupForm.querySelector("button[type='submit']");
  button.disabled = isBusy;
  if (message) {
    elements.fileStatus.textContent = message;
  }
}

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

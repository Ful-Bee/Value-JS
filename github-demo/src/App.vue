<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import {
  apiOrigin,
  buildFixedPackPayload,
  downloadTextFile,
  fetchCoreStatus,
  recordDemoVisit,
  submitDemoIntent,
  formatBytes,
  packSource,
  runPackSelfCheck,
} from "./api.js";
import { COPY, initialLang } from "./i18n.js";

const lang = ref(initialLang());
const t = computed(() => COPY[lang.value]);

const STEPS = computed(() => [
  { id: "source", label: t.value.stepSource, desc: t.value.stepSourceDesc },
  { id: "pack", label: t.value.stepPack, desc: t.value.stepPackDesc },
  { id: "done", label: t.value.stepDone, desc: t.value.stepDoneDesc },
]);

const step = ref("source");
const sourceName = ref("");
const sourceContent = ref("");
const dragOver = ref(false);
const fileInput = ref(null);
const coreStatus = ref(null);
const statusProbeFailed = ref(false);
const packServiceDown = ref(false);
const packing = ref(false);
const packError = ref("");
const packProgress = ref(0);
const progressLabel = computed(() => {
  const value = packProgress.value;
  if (value < 25) return t.value.progressRead;
  if (value < 55) return t.value.progressAnalyze;
  if (value < 80) return t.value.progressBuild;
  return t.value.progressWrite;
});
const result = ref(null);
const selfCheckLoading = ref(false);
const selfCheckError = ref("");
const selfCheckReport = ref(null);

const intent = ref("");
const partnerKind = ref("consult");
const person = ref("");
const org = ref("");
const contact = ref("");
const note = ref("");
const intentSent = ref("");
const intentHint = ref("");

let progressTimer = null;

const stepIndex = computed(() =>
  STEPS.value.findIndex((s) => s.id === step.value),
);
const origin = computed(() => apiOrigin());
const sourceBytes = computed(
  () => new TextEncoder().encode(sourceContent.value || "").length,
);
const contactEmail = String(
  import.meta.env.VITE_VALUEJS_CONTACT_EMAIL || "",
).trim();
const publicEmail = contactEmail || "634688344@qq.com";
const wechatQrUrl = `${import.meta.env.BASE_URL}wechat.jpg`;

watch(
  lang,
  (value) => {
    localStorage.setItem("valuejs.github.lang", value);
    document.documentElement.lang = value === "zh" ? "zh-CN" : "en";
    document.title = value === "zh" ? "ValueJS 演示" : "ValueJS Demo";
  },
  { immediate: true },
);

function setLang(next) {
  lang.value = next;
}

function setStep(id) {
  const next = STEPS.value.findIndex((s) => s.id === id);
  if (next < 0 || next > stepIndex.value) return;
  step.value = id;
}

async function readFile(file) {
  if (!file) return;
  sourceName.value = file.name;
  sourceContent.value = await file.text();
  result.value = null;
  packError.value = "";
  selfCheckReport.value = null;
  resetIntent();
}

function onPick(e) {
  readFile(e.target.files?.[0]);
  e.target.value = "";
}

async function loadSample() {
  const res = await fetch(`${import.meta.env.BASE_URL}sample-fixture.js`);
  sourceName.value = "sample-fixture.js";
  sourceContent.value = await res.text();
  result.value = null;
  packError.value = "";
  selfCheckReport.value = null;
  resetIntent();
}

function startProgress() {
  packProgress.value = 6;
  clearInterval(progressTimer);
  progressTimer = setInterval(() => {
    if (packProgress.value >= 96 || !packing.value) return;
    const remaining = 97 - packProgress.value;
    packProgress.value += Math.max(1, Math.round(remaining * 0.06));
  }, 400);
}

const SOURCE_MAX_BYTES = 2 * 1024 * 1024;

async function runPack() {
  if (packing.value || !sourceContent.value) return;
  if (sourceBytes.value > SOURCE_MAX_BYTES) {
    step.value = "pack";
    packError.value = t.value.sourceTooLarge;
    return;
  }
  packing.value = true;
  packServiceDown.value = false;
  packError.value = "";
  result.value = null;
  selfCheckReport.value = null;
  selfCheckError.value = "";
  startProgress();
  try {
    const packed = await packSource(
      buildFixedPackPayload({
        sourceName: sourceName.value,
        sourceContent: sourceContent.value,
      }),
    );
    result.value = packed;
    packProgress.value = 100;
    step.value = "done";
  } catch (e) {
    if (e?.serviceDown) {
      packServiceDown.value = true;
      packError.value = t.value.serviceUnavailable;
    } else {
      packError.value =
        e?.code === "daily_limit"
          ? t.value.dailyLimit
          : e?.code === "source_too_large"
            ? t.value.sourceTooLarge
            : e?.message || String(e);
    }
    packProgress.value = 0;
  } finally {
    packing.value = false;
    clearInterval(progressTimer);
  }
}

function beginPack() {
  step.value = "pack";
  runPack();
}

async function runSelfCheck() {
  if (!result.value?.outputContent) return;
  selfCheckLoading.value = true;
  selfCheckError.value = "";
  try {
    const payload = buildFixedPackPayload({
      sourceName: sourceName.value,
      sourceContent: sourceContent.value,
    });
    selfCheckReport.value = await runPackSelfCheck({
      outputContent: result.value.outputContent,
      outputFormat: payload.outputFormat,
      umdGlobalName: payload.umdGlobalName,
    });
  } catch (e) {
    selfCheckError.value = e?.message || String(e);
  } finally {
    selfCheckLoading.value = false;
  }
}

function download() {
  if (!result.value?.outputContent) return;
  downloadTextFile(
    result.value.downloadName || "protected.js",
    result.value.outputContent,
  );
}

function resetIntent() {
  intent.value = "";
  intentSent.value = "";
  intentHint.value = "";
  note.value = "";
  person.value = "";
  org.value = "";
  contact.value = "";
  partnerKind.value = "consult";
}

function again() {
  step.value = "source";
  result.value = null;
  packError.value = "";
  packProgress.value = 0;
  selfCheckReport.value = null;
  selfCheckError.value = "";
  resetIntent();
}

function openIntent(id) {
  intent.value = id;
  intentSent.value = "";
  intentHint.value = "";
}

async function submitIntent() {
  intentHint.value = "";
  try {
    await submitDemoIntent({
      intent: intent.value,
      kind: intent.value === "partner" ? partnerKind.value : "",
      name: person.value,
      org: org.value,
      contact: contact.value,
      note: note.value,
      sourceName: sourceName.value,
    });
    intentSent.value = intent.value;
  } catch (e) {
    intentHint.value = e?.message || String(e);
  }
}

onMounted(async () => {
  recordDemoVisit();
  if (!origin.value) {
    coreStatus.value = { ok: false };
    return;
  }
  try {
    coreStatus.value = await fetchCoreStatus();
    statusProbeFailed.value = false;
  } catch {
    // 探活失败不阻塞：visit/pack 仍会直连 FC，避免网关偶发误报「服务不可用」
    coreStatus.value = { ok: true, probeFailed: true };
    statusProbeFailed.value = true;
  }
});

onUnmounted(() => clearInterval(progressTimer));
</script>

<template>
  <div class="flow wide">
    <header class="card hero">
      <div>
        <h1>{{ t.title }}</h1>
        <p class="muted sub">
          {{ t.subLead }}<strong>{{ t.subEm }}</strong>
        </p>
      </div>
      <div class="hero-side">
        <div class="langs" role="group">
          <button
            type="button"
            :class="{ on: lang === 'zh' }"
            @click="setLang('zh')"
          >
            中文
          </button>
          <button
            type="button"
            :class="{ on: lang === 'en' }"
            @click="setLang('en')"
          >
            EN
          </button>
        </div>
        <div
          class="pill"
          :class="{ bad: packServiceDown, warn: statusProbeFailed && !packServiceDown }"
        >
          <template v-if="!origin">{{ t.unconfigured }}</template>
          <template v-else-if="packServiceDown">{{ t.serviceUnavailable }}</template>
          <template v-else-if="!coreStatus">{{ t.connecting }}</template>
          <template v-else-if="statusProbeFailed">{{ t.serviceUnstable }}</template>
          <template v-else>{{ t.ready }}</template>
        </div>
      </div>
    </header>

    <div class="content">
      <div class="workspace">
        <div class="main-col">
          <ol class="stepper">
            <li
              v-for="(s, i) in STEPS"
              :key="s.id"
              :class="{ active: s.id === step, done: i < stepIndex }"
            >
              <button
                type="button"
                :disabled="i > stepIndex"
                @click="setStep(s.id)"
              >
                <span class="idx">{{ i + 1 }}</span>
                <span>
                  <strong>{{ s.label }}</strong>
                  <small>{{ s.desc }}</small>
                </span>
              </button>
            </li>
          </ol>

          <main class="card stage">
            <section v-if="step === 'source'" class="panel">
              <h2>{{ t.chooseTitle }}</h2>
              <p class="muted">{{ t.chooseLead }}</p>
              <div
                class="drop"
                :class="{ over: dragOver, filled: !!sourceName }"
                @dragenter.prevent="dragOver = true"
                @dragover.prevent="dragOver = true"
                @dragleave.prevent="dragOver = false"
                @drop.prevent="
                  dragOver = false;
                  readFile($event.dataTransfer?.files?.[0]);
                "
              >
                <strong>{{ sourceName || t.dropEmpty }}</strong>
                <span class="muted">{{
                  sourceName ? formatBytes(sourceBytes) : t.dropHint
                }}</span>
              </div>
              <div class="actions">
                <button
                  class="btn primary"
                  type="button"
                  @click="fileInput?.click()"
                >
                  {{ t.pick }}
                </button>
                <button class="btn" type="button" @click="loadSample">
                  {{ t.sample }}
                </button>
                <input
                  ref="fileInput"
                  class="hidden"
                  type="file"
                  accept=".js,.mjs,.cjs,text/javascript"
                  @change="onPick"
                />
              </div>
              <pre v-if="sourceContent" class="source-preview"
                >{{ sourceContent.slice(0, 900)
                }}{{ sourceContent.length > 900 ? "\n…" : "" }}</pre
              >
            </section>

            <section v-else-if="step === 'pack'" class="panel">
              <h2>{{ t.packing }}</h2>
              <p class="muted">{{ sourceName }} · {{ t.packingLead }}</p>
              <div class="progress-head">
                <span>{{ progressLabel }}</span>
                <strong>{{ packProgress }}%</strong>
              </div>
              <div class="bar">
                <span :style="{ width: packProgress + '%' }" />
              </div>
              <p v-if="packError" class="banner">{{ packError }}</p>
              <button
                v-if="packError"
                class="btn primary"
                type="button"
                @click="runPack"
              >
                {{ t.retry }}
              </button>
            </section>

            <section v-else class="panel">
              <h2>{{ t.doneTitle }}</h2>
              <div v-if="result" class="summary">
                <div>
                  <span>{{ t.artifact }}</span
                  ><strong>{{ result.downloadName }}</strong>
                </div>
                <div>
                  <span>{{ t.size }}</span
                  ><span>{{ formatBytes(result.outputBytes) }}</span>
                </div>
              </div>
              <div class="actions">
                <button class="btn primary" type="button" @click="download">
                  {{ t.download }}
                </button>
                <button
                  class="btn"
                  type="button"
                  :disabled="selfCheckLoading"
                  @click="runSelfCheck"
                >
                  {{ selfCheckLoading ? t.selfChecking : t.selfCheck }}
                </button>
                <button class="btn" type="button" @click="again">
                  {{ t.again }}
                </button>
              </div>
              <p v-if="selfCheckError" class="banner">{{ selfCheckError }}</p>
              <div
                v-if="selfCheckReport"
                class="report"
                :class="{ ok: selfCheckReport.ok }"
              >
                <strong>{{
                  selfCheckReport.ok ? t.selfPass : t.selfFail
                }}</strong>
                <details>
                  <summary>{{ t.details }}</summary>
                  <p class="muted">{{ t.detailsNote }}</p>
                  <ul>
                    <li v-for="c in selfCheckReport.checks || []" :key="c.id">
                      {{ c.ok ? "✓" : "✗" }} {{ c.message }}
                    </li>
                  </ul>
                </details>
              </div>
            </section>
            <div v-if="step === 'source'" class="stage-footer">
              <button
                class="btn primary"
                type="button"
                :disabled="!sourceContent || !origin"
                @click="beginPack"
              >
                {{ t.start }}
              </button>
            </div>
          </main>
        </div>

        <aside class="side">
          <section v-if="step !== 'done'" class="card preview">
            <h2>{{ t.previewTitle }}</h2>
            <div class="notice">
              <strong>{{ t.securityTitle }}</strong>
              <p>{{ t.securityBody }}</p>
              <strong>{{ t.compatTitle }}</strong>
              <p>{{ t.compatBody }}</p>
              <strong>{{ t.protocolTitle }}</strong>
              <p>{{ t.protocolBody }}</p>
            </div>
            <div class="roadmap">
              <p class="future-label">{{ t.futureTitle }}</p>
              <ul class="future">
                <li>{{ t.futureLocal }}</li>
                <li>{{ t.futurePrivate }}</li>
                <li>{{ t.futureTime }}</li>
              </ul>
            </div>
          </section>

          <section v-else class="card next">
            <h2>{{ t.nextTitle }}</h2>
            <p class="muted">{{ t.nextLead }}</p>
            <div
              class="intent-list"
              role="radiogroup"
              :aria-label="t.nextTitle"
            >
              <button
                type="button"
                :class="{ on: intent === 'useful' }"
                role="radio"
                :aria-checked="intent === 'useful'"
                @click="openIntent('useful')"
              >
                <strong>{{ t.usefulTitle }}</strong>
                <small>{{ t.usefulDesc }}</small>
              </button>
              <button
                type="button"
                :class="{ on: intent === 'feedback' }"
                role="radio"
                :aria-checked="intent === 'feedback'"
                @click="openIntent('feedback')"
              >
                <strong>{{ t.feedbackTitle }}</strong>
                <small>{{ t.feedbackDesc }}</small>
              </button>
              <button
                type="button"
                :class="{ on: intent === 'partner' }"
                role="radio"
                :aria-checked="intent === 'partner'"
                @click="openIntent('partner')"
              >
                <strong>{{ t.partnerTitle }}</strong>
                <small>{{ t.partnerDesc }}</small>
              </button>
            </div>

            <form
              v-if="intent && intentSent !== intent"
              class="intent-form"
              @submit.prevent="submitIntent"
            >
              <div v-if="intent === 'partner'" class="kinds">
                <label
                  ><input v-model="partnerKind" type="radio" value="consult" />
                  {{ t.intentConsult }}</label
                >
                <label
                  ><input v-model="partnerKind" type="radio" value="partner" />
                  {{ t.intentPartner }}</label
                >
                <label
                  ><input v-model="partnerKind" type="radio" value="invest" />
                  {{ t.intentInvest }}</label
                >
              </div>
              <label v-if="intent === 'partner'" class="field">
                <span>{{ t.name }}</span>
                <input v-model="person" required type="text" />
              </label>
              <label v-if="intent === 'partner'" class="field">
                <span>{{ t.org }}</span>
                <input v-model="org" type="text" />
              </label>
              <label v-if="intent !== 'useful'" class="field">
                <span>{{ t.contact }}</span>
                <input
                  v-model="contact"
                  :required="intent === 'partner'"
                  type="text"
                />
              </label>
              <label class="field">
                <span>{{ intent === "feedback" ? t.problem : t.note }}</span>
                <textarea
                  v-model="note"
                  :required="intent === 'feedback'"
                  rows="4"
                />
              </label>
              <button class="btn primary" type="submit">{{ t.send }}</button>
              <p v-if="intentHint" class="banner">{{ intentHint }}</p>
            </form>

            <p v-if="intentSent === intent && intent" class="sent">
              {{
                intent === "feedback"
                  ? t.sentFeedback
                  : intent === "useful"
                    ? t.sentUseful
                    : t.sentPartner
              }}
            </p>

            <div class="contact-card">
              <strong>{{ t.contactTitle }}</strong>
              <a :href="`mailto:${publicEmail}`">{{ publicEmail }}</a>
              <span class="muted">{{ t.contactEmailHint }}</span>
              <details class="wechat">
                <summary>{{ t.contactWechat }}</summary>
                <img :src="wechatQrUrl" :alt="t.scanWechat" />
                <small>{{ t.scanWechat }}</small>
              </details>
            </div>
          </section>
        </aside>
      </div>
    </div>

    <footer class="site-footer">
      <span>{{ t.footerCompany }}</span>
      <span class="footer-separator">·</span>
      <span>{{ t.poweredBy }}</span>
      <a href="https://fulbee.com" target="_blank" rel="noreferrer"
        >fulbee.com</a
      >
    </footer>
  </div>
</template>

<style scoped>
.flow {
  max-width: 1040px;
  height: 100%;
  margin: 0 auto;
  padding: 28px 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow: hidden;
}
.content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.flow.wide {
  max-width: 1180px;
}
.hero {
  padding: 14px 20px;
  display: flex;
  justify-content: space-between;
  gap: 16px;
}
.hero-side {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
}
.langs {
  display: flex;
  border: 1px solid var(--fv-line);
  border-radius: 999px;
  overflow: hidden;
  background: #fff;
}
.langs button {
  border: 0;
  background: transparent;
  padding: 6px 12px;
  cursor: pointer;
  color: var(--fv-muted);
}
.langs button.on {
  background: var(--fv-ink);
  color: #fff;
}
.eyebrow {
  margin: 0 0 6px;
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--fv-accent);
  font-weight: 700;
}
h1 {
  margin: 0;
  font-size: 24px;
}
h2 {
  margin: 0;
  font-size: 18px;
}
.sub {
  margin: 4px 0 0;
  max-width: 40rem;
  line-height: 1.5;
}
.sub strong {
  color: var(--fv-ink);
  font-weight: 600;
}
.pill {
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  background: rgba(36, 138, 61, 0.12);
  color: var(--fv-ok);
}
.pill.bad {
  background: rgba(201, 52, 0, 0.12);
  color: var(--fv-danger);
}
.pill.warn {
  background: rgba(180, 130, 0, 0.14);
  color: #9a6b00;
}
.preview {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.preview > h2 {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.55;
}
.kicker {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--fv-accent);
}
.notice {
  border-radius: 10px;
  padding: 10px 12px;
  background: rgba(201, 52, 0, 0.05);
}
.notice strong {
  display: block;
  font-size: 12px;
  font-weight: 600;
}
.notice strong + p {
  margin-top: 2px;
}
.notice p + strong {
  margin-top: 8px;
}
.notice p {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: #3a3a3c;
}
.roadmap {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}
.future-label {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #fff;
  background: var(--fv-accent);
  border-radius: 999px;
  padding: 4px 10px;
}
.future {
  display: grid;
  grid-template-columns: 1fr;
  gap: 8px;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}
.future li {
  border-radius: 12px;
  border: 1px solid rgba(0, 113, 227, 0.28);
  background: linear-gradient(180deg, rgba(0, 113, 227, 0.1), #fff 70%);
  padding: 10px 12px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--fv-ink);
}
.stepper {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin: 0;
  padding: 0;
}
.stepper button {
  width: 100%;
  text-align: left;
  display: flex;
  gap: 10px;
  align-items: center;
  border: 0;
  background: #fff;
  border-radius: 12px;
  padding: 12px;
  box-shadow: var(--fv-shadow);
  cursor: pointer;
}
.stepper button:disabled {
  cursor: default;
  opacity: 0.55;
}
.stepper .idx {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #eef3f8;
  font-weight: 700;
  flex: none;
}
.stepper li.active .idx {
  background: var(--fv-accent);
  color: #fff;
}
.stepper small,
.intent-list small {
  display: block;
  color: var(--fv-muted);
  font-size: 12px;
  font-weight: 400;
}
.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 18px;
  align-items: start;
}
.main-col,
.side {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.side {
  position: sticky;
  top: 0;
  max-height: 100%;
  overflow-y: auto;
}
.stage,
.next {
  padding: 22px 24px;
}
.stage {
  min-height: 320px;
  display: flex;
  flex-direction: column;
}
.stage-footer {
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid var(--fv-line);
  display: flex;
  justify-content: flex-end;
}
.next {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.drop {
  border: 1.5px dashed rgba(0, 0, 0, 0.16);
  border-radius: 12px;
  min-height: 140px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  text-align: center;
  padding: 16px;
}
.drop.over,
.drop.filled {
  border-color: var(--fv-accent);
  background: rgba(0, 113, 227, 0.04);
}
.actions,
.footer {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.action-footer {
  justify-content: flex-end;
}
.site-footer {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 7px;
  padding: 8px 0 4px;
  color: var(--fv-muted);
  font-size: 12px;
}
.site-footer a {
  color: var(--fv-accent);
  text-decoration: none;
}
.site-footer a:hover {
  text-decoration: underline;
}
.footer-separator {
  opacity: 0.55;
}
.hidden {
  display: none;
}
.source-preview {
  margin: 0;
  max-height: 220px;
  overflow: auto;
  padding: 12px;
  border-radius: 10px;
  background: #f6f7f9;
  font-size: 12px;
}
.progress-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  font-size: 13px;
}
.progress-head strong {
  font-variant-numeric: tabular-nums;
}
.bar {
  height: 8px;
  border-radius: 999px;
  background: #e8e8ed;
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  background: var(--fv-accent);
}
.banner {
  margin: 0;
  color: var(--fv-danger);
}
.summary {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.summary div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.report {
  border-radius: 10px;
  padding: 12px;
  background: rgba(201, 52, 0, 0.06);
}
.report.ok {
  background: rgba(36, 138, 61, 0.08);
}
.report ul {
  margin: 8px 0 0;
  padding-left: 18px;
}
.report summary {
  cursor: pointer;
  margin-top: 8px;
}
.intent-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.intent-list button {
  text-align: left;
  border: 1px solid var(--fv-line);
  background: #fff;
  border-radius: 12px;
  padding: 12px;
  cursor: pointer;
}
.intent-list button.on {
  border-color: var(--fv-accent);
  background: rgba(0, 113, 227, 0.05);
}
.intent-form,
.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.field span {
  font-size: 13px;
  color: var(--fv-muted);
}
.field input,
.field textarea {
  border: 1px solid var(--fv-line);
  border-radius: 10px;
  padding: 8px 10px;
  background: #fff;
}
.kinds {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 14px;
}
.sent {
  margin: 0;
  line-height: 1.5;
}
.contact-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
  padding-top: 14px;
  border-top: 1px solid var(--fv-line);
}
.contact-card a {
  color: var(--fv-accent);
  text-decoration: none;
}
.contact-card a:hover {
  text-decoration: underline;
}
.wechat {
  margin-top: 4px;
}
.wechat summary {
  cursor: pointer;
  color: var(--fv-accent);
  font-size: 13px;
}
.wechat img {
  display: block;
  width: min(220px, 100%);
  margin-top: 10px;
  border-radius: 10px;
}
.wechat small {
  display: block;
  margin-top: 6px;
  color: var(--fv-muted);
}
@media (max-width: 860px) {
  .stepper {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 720px) {
  .workspace {
    grid-template-columns: 1fr;
  }
  .side {
    position: static;
    max-height: none;
  }
}
@media (max-width: 600px) {
  .hero {
    flex-direction: column;
    align-items: flex-start;
  }
  .hero-side {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>

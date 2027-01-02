/**
 * agent-voice.js — Real-time voice mode overlay for Ask Simon (shizhang.github.io)
 *
 * Features:
 * - Streaming sentence-level TTS via backend POST /tts (Edge Neural TTS + CF fallback)
 * - Browser SpeechSynthesis last-resort fallback
 * - Pre-cached static voice fillers for low-latency RAG retrieval feel
 * - Audio-reactive organic fluid orb driven by Web Audio API AnalyserNode
 * - Instant Barge-in (interrupt) on orb tap, Spacebar, or button click
 * - Shared conversation history & source popups with agent-chat.js
 */
(function () {
  'use strict';

  function initVoiceModule() {
    const bridge = window.__SimonChatBridge;
    if (!bridge) return;

    const panel = bridge.getPanel();
    const voiceToggleBtn = bridge.getVoiceToggleBtn();
    const voiceInputBtn = bridge.getVoiceInputBtn();
    if (!panel || !voiceToggleBtn) return;

    // ─── Styles ──────────────────────────────────────────────
    const VOICE_STYLE = /*css*/`
      .ac-drawer.ac-voice-active > .ac-body,
      .ac-drawer.ac-voice-active > .ac-input-wrap,
      .ac-drawer.ac-voice-active > .ac-debug {
        display: none !important;
      }

      .ac-voice-stage {
        display: none;
        flex: 1 1 auto;
        min-height: 0;
        position: relative;
        z-index: 1;
        flex-direction: column;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        max-width: 820px;
        margin: 0 auto;
        padding: 24px 28px 28px;
        gap: 18px;
        overflow: hidden;
      }
      .ac-drawer.ac-voice-active > .ac-voice-stage {
        display: flex;
      }

      .ac-voice-topbar {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .ac-voice-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-family: var(--font-body, 'DM Mono', monospace);
        font-size: 9px;
        letter-spacing: .16em;
        text-transform: uppercase;
        color: var(--fg-dim, oklch(55% 0.006 80));
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid oklch(28% 0.008 55);
        background: oklch(14% 0.008 55 / 0.7);
      }
      .ac-voice-pill-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: oklch(55% 0.006 80);
        transition: background .25s, box-shadow .25s;
      }
      .ac-voice-stage[data-state="listening"] .ac-voice-pill-dot {
        background: oklch(75% 0.19 150);
        box-shadow: 0 0 10px oklch(75% 0.19 150 / 0.7);
      }
      .ac-voice-stage[data-state="thinking"] .ac-voice-pill-dot,
      .ac-voice-stage[data-state="speaking"] .ac-voice-pill-dot {
        background: var(--accent, oklch(72% 0.20 45));
        box-shadow: 0 0 10px var(--accent, oklch(72% 0.20 45));
      }

      .ac-voice-toggles {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .ac-voice-chip {
        background: none;
        border: 1px solid oklch(28% 0.008 55);
        color: var(--fg-dim, oklch(55% 0.006 80));
        font-family: var(--font-body, 'DM Mono', monospace);
        font-size: 9px;
        letter-spacing: .08em;
        text-transform: uppercase;
        padding: 4px 8px;
        border-radius: 999px;
        cursor: pointer;
        transition: border-color .2s, color .2s, background .2s;
      }
      .ac-voice-chip:hover {
        border-color: var(--accent, oklch(72% 0.20 45));
        color: var(--fg, oklch(95% 0.008 80));
      }
      .ac-voice-chip.active {
        border-color: var(--accent, oklch(72% 0.20 45));
        color: var(--accent, oklch(72% 0.20 45));
        background: color-mix(in oklch, var(--accent, oklch(72% 0.20 45)) 12%, transparent);
      }

      .ac-voice-orb-wrap {
        position: relative;
        width: min(240px, 30vh);
        height: min(240px, 30vh);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }
      .ac-voice-orb-canvas {
        width: 100%;
        height: 100%;
        display: block;
      }
      .ac-voice-orb-hint {
        position: absolute;
        bottom: 6px;
        font-family: var(--font-display, 'Bebas Neue', sans-serif);
        font-size: 12px;
        letter-spacing: .24em;
        color: var(--fg-dim, oklch(62% 0.006 80));
        pointer-events: none;
        text-transform: uppercase;
        opacity: .9;
      }

      .ac-voice-user-caption {
        display: none;
        flex: 0 0 auto;
        max-width: 100%;
        font-family: var(--font-body, 'DM Mono', monospace);
        font-size: 11px;
        line-height: 1.45;
        color: oklch(78% 0.08 150);
        background: oklch(75% 0.19 150 / 0.10);
        border: 1px solid oklch(75% 0.19 150 / 0.25);
        border-radius: 999px;
        padding: 3px 12px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ac-voice-user-caption.visible { display: inline-block; }
      .ac-voice-bg-pill {
        display: none;
        align-items: center;
        gap: 8px;
        max-width: 90%;
        font-family: var(--font-body, 'DM Mono', monospace);
        font-size: 10px;
        color: var(--accent, oklch(72% 0.20 45));
        background: color-mix(in oklch, var(--accent, oklch(72% 0.20 45)) 12%, transparent);
        border: 1px solid color-mix(in oklch, var(--accent, oklch(72% 0.20 45)) 35%, transparent);
        border-radius: 999px;
        padding: 3px 10px;
      }
      .ac-voice-bg-pill.visible { display: inline-flex; }
      .ac-voice-bg-pill-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ac-voice-bg-pill-cancel {
        background: none;
        border: none;
        color: inherit;
        font-size: 12px;
        line-height: 1;
        cursor: pointer;
        opacity: .75;
        padding: 0 2px;
      }
      .ac-voice-bg-pill-cancel:hover { opacity: 1; }
      .ac-voice-starters {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 8px;
        max-width: 640px;
      }
      .ac-voice-starters.hidden { display: none; }
      .ac-voice-starter-chip {
        background: oklch(100% 0 0 / 0.04);
        border: 1px solid oklch(100% 0 0 / 0.14);
        color: var(--fg-dim, oklch(72% 0.006 80));
        font-family: var(--font-body, 'DM Mono', monospace);
        font-size: 11px;
        padding: 5px 12px;
        border-radius: 999px;
        cursor: pointer;
        transition: border-color .2s, color .2s, background .2s, transform .15s;
      }
      .ac-voice-starter-chip:hover {
        border-color: var(--accent, oklch(72% 0.20 45));
        color: var(--fg, oklch(96% 0.008 80));
        background: oklch(72% 0.20 45 / 0.12);
        transform: translateY(-1px);
      }
      .ac-voice-ctrl-btn:disabled {
        opacity: .35;
        cursor: not-allowed;
        pointer-events: none;
      }
      .ac-voice-caption-box {
        width: 100%;
        max-width: 680px;
        min-height: 110px;
        max-height: 240px;
        flex: 1 1 auto;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        gap: 10px;
        padding: 0 12px;
      }
      .ac-voice-caption {
        font-family: var(--font-body, 'DM Mono', monospace);
        font-size: 15px;
        line-height: 1.75;
        color: var(--fg, oklch(96% 0.008 80));
        flex: 0 1 auto;
        min-height: 0;
        width: 100%;
        max-height: 124px;
        overflow-y: auto;
        scrollbar-width: none;
        word-break: break-word;
      }
      .ac-voice-caption::-webkit-scrollbar { display: none; }
      .ac-voice-caption.dim {
        color: var(--fg-dim, oklch(66% 0.006 80));
        font-style: italic;
        font-size: 13px;
      }
      .ac-voice-sources {
        flex: 0 0 auto;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 6px;
      }

      .ac-voice-fallback-form {
        display: none;
        width: 100%;
        gap: 8px;
        align-items: center;
      }
      .ac-voice-fallback-form.visible {
        display: flex;
      }
      .ac-voice-fallback-input {
        flex: 1 1 auto;
        background: oklch(16% 0.01 55);
        border: 1px solid oklch(28% 0.008 55);
        border-radius: 6px;
        padding: 8px 10px;
        font-family: var(--font-body, 'DM Mono', monospace);
        font-size: 11px;
        color: var(--fg, oklch(95% 0.008 80));
        outline: none;
      }
      .ac-voice-fallback-input:focus {
        border-color: var(--accent, oklch(72% 0.20 45));
      }

      .ac-voice-controls {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 16px;
        padding-top: 6px;
      }
      .ac-voice-ctrl-btn {
        width: 42px;
        height: 42px;
        border-radius: 50%;
        border: 1px solid oklch(30% 0.008 55);
        background: oklch(16% 0.01 55 / 0.85);
        color: var(--fg-dim, oklch(70% 0.006 80));
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: border-color .2s, color .2s, transform .15s, background .2s;
      }
      .ac-voice-ctrl-btn:hover {
        border-color: var(--accent, oklch(72% 0.20 45));
        color: var(--fg, oklch(95% 0.008 80));
      }
      .ac-voice-ctrl-btn:active { transform: scale(.94); }
      .ac-voice-ctrl-btn svg { width: 17px; height: 17px; }
      .ac-voice-ctrl-btn.muted {
        color: oklch(72% 0.20 30);
        border-color: oklch(72% 0.20 30 / 0.6);
      }

      .ac-voice-mic-main {
        width: 60px;
        height: 60px;
        border-radius: 50%;
        border: none;
        background: var(--accent, oklch(72% 0.20 45));
        color: oklch(10% 0.012 55);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        box-shadow: 0 0 28px var(--accent-dim, oklch(72% 0.20 45 / 0.25));
        transition: transform .18s cubic-bezier(.16,1,.3,1), box-shadow .25s, background .25s;
      }
      .ac-voice-mic-main:hover { transform: scale(1.05); }
      .ac-voice-mic-main:active { transform: scale(.95); }
      .ac-voice-mic-main svg { width: 24px; height: 24px; }
      .ac-voice-stage[data-state="listening"] .ac-voice-mic-main {
        background: oklch(75% 0.19 150);
        box-shadow: 0 0 32px oklch(75% 0.19 150 / 0.45);
      }
      .ac-voice-stage[data-state="speaking"] .ac-voice-mic-main,
      .ac-voice-stage[data-state="thinking"] .ac-voice-mic-main {
        background: oklch(68% 0.18 30);
        box-shadow: 0 0 26px oklch(68% 0.18 30 / 0.4);
      }
    `;
    const styleEl = document.createElement('style');
    styleEl.textContent = VOICE_STYLE;
    document.head.appendChild(styleEl);

    // ─── Build Voice Stage DOM ───────────────────────────────
    const stage = document.createElement('div');
    stage.className = 'ac-voice-stage';
    stage.dataset.state = 'idle';
    stage.innerHTML = `
      <div class="ac-voice-topbar">
        <div class="ac-voice-pill"><span class="ac-voice-pill-dot"></span><span id="ac-voice-state-label">READY</span></div>
        <div class="ac-voice-toggles">
          <button class="ac-voice-chip" id="ac-voice-lang" type="button" title="Speech recognition language">AUTO</button>
          <button class="ac-voice-chip active" id="ac-voice-handsfree" type="button" title="Full-duplex mode: keep mic live and speak anytime to interrupt">DUPLEX</button>
        </div>
      </div>
      <div class="ac-voice-bg-pill" id="ac-voice-bg-pill" aria-live="polite">
        <span class="ac-voice-bg-pill-text" id="ac-voice-bg-pill-text"></span>
        <button class="ac-voice-bg-pill-cancel" id="ac-voice-bg-pill-cancel" type="button" title="Cancel lookup" aria-label="Cancel lookup">×</button>
      </div>
      <div class="ac-voice-orb-wrap" id="ac-voice-orb-wrap" role="button" tabindex="0" aria-label="Tap to speak or interrupt">
        <canvas class="ac-voice-orb-canvas" id="ac-voice-orb-canvas" width="440" height="440"></canvas>
        <span class="ac-voice-orb-hint" id="ac-voice-orb-hint">TAP TO SPEAK</span>
      </div>
      <div class="ac-voice-caption-box">
        <div class="ac-voice-user-caption" id="ac-voice-user-caption"></div>
        <div class="ac-voice-caption dim" id="ac-voice-caption">Tap the orb or press Space to talk with Simon's digital twin.</div>
        <div class="ac-voice-sources" id="ac-voice-sources"></div>
      </div>
      <div class="ac-voice-starters" id="ac-voice-starters"></div>
      <form class="ac-voice-fallback-form" id="ac-voice-fallback-form">
        <input class="ac-voice-fallback-input" id="ac-voice-fallback-input" type="text" placeholder="Type to hear Simon reply aloud..." />
        <button class="ac-btn" type="submit">Ask</button>
      </form>
      <div class="ac-voice-controls">
        <button class="ac-voice-ctrl-btn" id="ac-voice-mute" type="button" aria-label="Mute speaker" title="Mute / Unmute">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
        </button>
        <button class="ac-voice-mic-main" id="ac-voice-mic-main" type="button" aria-label="Speak or interrupt">
          <svg id="ac-voice-mic-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
        </button>
        <button class="ac-voice-ctrl-btn" id="ac-voice-replay" type="button" aria-label="Replay last answer" title="Replay last answer" disabled>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
        </button>
        <button class="ac-voice-ctrl-btn" id="ac-voice-to-text" type="button" aria-label="Switch to text chat" title="Switch to text view">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        </button>
      </div>
    `;

    const disclaimerEl = panel.querySelector('.ac-disclaimer');
    if (disclaimerEl) panel.insertBefore(stage, disclaimerEl);
    else panel.appendChild(stage);

    const stateLabelEl = document.getElementById('ac-voice-state-label');
    const langBtn = document.getElementById('ac-voice-lang');
    const handsfreeBtn = document.getElementById('ac-voice-handsfree');
    const orbWrap = document.getElementById('ac-voice-orb-wrap');
    const orbCanvas = document.getElementById('ac-voice-orb-canvas');
    const orbHintEl = document.getElementById('ac-voice-orb-hint');
    const captionEl = document.getElementById('ac-voice-caption');
    const sourcesEl = document.getElementById('ac-voice-sources');
    const fallbackForm = document.getElementById('ac-voice-fallback-form');
    const fallbackInput = document.getElementById('ac-voice-fallback-input');
    const muteBtn = document.getElementById('ac-voice-mute');
    const micMainBtn = document.getElementById('ac-voice-mic-main');
    const bgPillEl = document.getElementById('ac-voice-bg-pill');
    const bgPillTextEl = document.getElementById('ac-voice-bg-pill-text');
    const bgPillCancelBtn = document.getElementById('ac-voice-bg-pill-cancel');
    const userCaptionEl = document.getElementById('ac-voice-user-caption');
    const startersEl = document.getElementById('ac-voice-starters');
    const replayBtn = document.getElementById('ac-voice-replay');
    const toTextBtn = document.getElementById('ac-voice-to-text');

    // ─── State ───────────────────────────────────────────────
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    const FILLERS = {
      zh: [
        'assets/voice-fillers/zh-1.mp3',
        'assets/voice-fillers/zh-2.mp3',
        'assets/voice-fillers/zh-3.mp3',
      ],
      en: [
        'assets/voice-fillers/en-1.mp3',
        'assets/voice-fillers/en-2.mp3',
        'assets/voice-fillers/en-3.mp3',
      ],
    };

    let voiceModeActive = false;
    let state = 'idle'; // 'idle' | 'listening' | 'thinking' | 'speaking'
    let langPref = 'auto'; // 'auto' | 'zh' | 'en' | 'ja' | 'ko' | 'es' | 'fr'
    let lastDetectedLang = (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
    const isMobileDevice = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
      || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    let duplexEnabled = !isMobileDevice;
    handsfreeBtn.classList.toggle('active', duplexEnabled);
    handsfreeBtn.textContent = duplexEnabled ? 'DUPLEX' : 'TAP';
    let isMuted = false;

    let audioCtx = null;
    let masterGain = null;
    let ttsAnalyser = null;
    let micStream = null;
    let micAnalyser = null;
    let micSource = null;

    // Full-duplex continuous PCM capture + voice barge-in state
    let duplexActive = false;
    let duplexProcessor = null;
    let duplexSilentGain = null;
    let duplexRaf = 0;
    let duplexPreBuffer = [];
    let duplexSpeechFrames = [];
    let duplexCapturing = false;
    let duplexCaptureStartedAt = 0;
    let duplexLastVoiceAt = 0;
    let duplexOnsetAt = 0;
    let duplexBargeAt = 0;
    let duplexNoiseFloor = 0.03;
    let duplexMaxLevel = 0;
    let duplexLastLogAt = 0;
    let duplexStarting = false;

    // Turn-taking: semantic EOT grace window + decoupled foreground/background RAG job
    let pendingUtterance = null; // { text, lang }
    let pendingGraceTimer = null;
    let activeThinkingUtterance = null; // { text, lang } while waiting for first audio
    let duplexCooldownUntil = 0; // post-TTS echo guard so speaker tail doesn't re-trigger mic
    let fgHasSpoken = false; // true once current foreground turn actually started audio playback
    let isTranscribingSTT = false; // true while /stt is in flight (don't silently drop speech!)
    let bgJob = null; // { id, query, displayQuery, lang, startedAt, status, abort, resultText, resultSources, resultMeta, resultLang, hadForegroundDetour }
    let bgJobSeq = 0;
    let bgAckTimer = null; // delay ack by ~1.2s so fast lookups speak the real answer directly!
    let pausedTurn = null; // { lang, items: [{ text, lang }] } saved on barge-in so false alarms auto-resume!
    let lastAnswer = null; // { text, lang, sources, meta } cached for instant repeat_last replay!
    let sttAbort = null;
    let duplexLastActivityAt = 0;
    let duplexPausedForIdle = false;
    let sourcePopupOpen = false;
    let hasSentFirstVoiceTurn = false;
    let spokenCaptionAccum = '';
    const DUPLEX_IDLE_PAUSE_MS = 150000;

    const ACK_POOL = {
      check_kb: {
        zh: ['好的，我帮你查一下。', '稍等，我翻一下资料。'],
        en: ['Sure, let me look that up for you.', 'One sec, let me check Simon\'s notes.'],
      },
      check_web: {
        zh: ['好的，我帮你查下最新信息。', '稍等，我上网确认一下。'],
        en: ['Sure, let me check the latest on that.', 'One moment, checking live info.'],
      },
      still_checking: {
        zh: ['还在帮你查刚才的问题，马上就好。'],
        en: ['Still checking that for you — almost ready.'],
      },
    };
    let ackPickCursor = 0;

    function pickAckPhrase(ackKey, fallbackAck, lang) {
      const norm = (lang || '').startsWith('zh') ? 'zh' : ((lang || '').startsWith('en') ? 'en' : null);
      const variants = ackKey && norm && ACK_POOL[ackKey] && ACK_POOL[ackKey][norm];
      if (variants && variants.length) {
        const cachedHits = variants.filter((p) => !!ttsBufferCache.get(norm + '::' + p));
        if (cachedHits.length) {
          return cachedHits[(ackPickCursor++) % cachedHits.length];
        }
        return variants[(ackPickCursor++) % variants.length];
      }
      return (fallbackAck || '').trim();
    }

    function playEarcon(kind) {
      if (isMuted || !audioCtx || !masterGain || audioCtx.state !== 'running') return;
      try {
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        if (kind === 'onset') {
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(660, now + 0.055);
        } else if (kind === 'interrupt') {
          osc.frequency.setValueAtTime(420, now);
          osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
        } else {
          osc.frequency.setValueAtTime(587, now);
          osc.frequency.exponentialRampToValueAtTime(880, now + 0.075);
        }
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.045, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.085);
      } catch {}
    }

    let recognition = null;
    let interimTranscript = '';
    let finalTranscript = '';
    let silenceCommitTimer = null;
    let manualStopTimer = null;
    let isFinishingSpeech = false;
    let speechActivityLevel = 0;

    let mediaRecorder = null;
    let recordedChunks = [];
    let recorderVadRaf = 0;
    let recorderHasSpeech = false;
    let recorderSilenceStart = 0;
    let recorderStartedAt = 0;
    let recorderCancelled = false;
    let isStartingRecorder = false;

    let turnAbort = null;
    let turnId = 0;
    let fillerTimer = null;
    let activeFillerSource = null;
    let activeFillerGain = null;
    const fillerBufferCache = new Map();
    const ttsBufferCache = new Map();
    const TTS_CACHE_MAX_ITEMS = 40;
    const TTS_CACHE_MAX_CHARS = 64;
    let ackPrewarmStarted = false;

    function ttsCacheGet(key) {
      if (!ttsBufferCache.has(key)) return null;
      const buf = ttsBufferCache.get(key);
      // Refresh LRU order
      ttsBufferCache.delete(key);
      ttsBufferCache.set(key, buf);
      return buf;
    }

    function ttsCacheSet(key, audioBuffer) {
      if (!key || !audioBuffer) return;
      if (ttsBufferCache.has(key)) ttsBufferCache.delete(key);
      ttsBufferCache.set(key, audioBuffer);
      while (ttsBufferCache.size > TTS_CACHE_MAX_ITEMS) {
        const oldestKey = ttsBufferCache.keys().next().value;
        ttsBufferCache.delete(oldestKey);
      }
    }

    function prewarmCommonAcks() {
      if (ackPrewarmStarted || !voiceModeActive) return;
      ackPrewarmStarted = true;
      const primaryLang = lastDetectedLang === 'zh' ? 'zh' : 'en';
      const secondaryLang = primaryLang === 'zh' ? 'en' : 'zh';
      const phrases = [
        { text: ACK_POOL.check_kb[primaryLang][0], lang: primaryLang },
        { text: ACK_POOL.check_kb[primaryLang][1], lang: primaryLang },
        { text: ACK_POOL.check_web[primaryLang][0], lang: primaryLang },
        { text: ACK_POOL.check_kb[secondaryLang][0], lang: secondaryLang },
      ];
      setTimeout(async () => {
        for (const item of phrases) {
          if (!voiceModeActive) return;
          if (state !== 'idle' || isTranscribingSTT || duplexCapturing) return;
          const cacheKey = item.lang + '::' + item.text;
          if (ttsCacheGet(cacheKey)) continue;
          const ctx = ensureAudioContext();
          if (!ctx) return;
          try {
            const resp = await fetch(bridge.getBackend() + '/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text: item.text, language: item.lang }),
            });
            if (!resp.ok || resp.status === 204) continue;
            const arr = await resp.arrayBuffer();
            if (!arr || !arr.byteLength) continue;
            const buf = await ctx.decodeAudioData(arr.slice(0));
            ttsCacheSet(cacheKey, buf);
            console.log('[agent-voice] ack prewarmed:', { lang: item.lang, text: item.text, durationSec: Number(buf.duration.toFixed(2)) });
          } catch {}
        }
      }, 3500);
    }

    // ─── AudioContext Helpers ────────────────────────────────
    function ensureAudioContext() {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioCtx = new Ctx();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = isMuted ? 0 : 1;
        ttsAnalyser = audioCtx.createAnalyser();
        ttsAnalyser.fftSize = 128;
        ttsAnalyser.smoothingTimeConstant = 0.78;
        masterGain.connect(ttsAnalyser);
        ttsAnalyser.connect(audioCtx.destination);
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    }

    async function ensureMicAnalyser() {
      if (micAnalyser && micStream && micStream.active) return;
      releaseMicStream();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        console.warn('[agent-voice] navigator.mediaDevices.getUserMedia unavailable');
        return;
      }
      try {
        const ctx = ensureAudioContext();
        if (!ctx) {
          console.warn('[agent-voice] AudioContext unavailable');
          return;
        }
        console.log('[agent-voice] requesting getUserMedia...');
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        const tracks = micStream.getAudioTracks().map((t) => ({
          label: t.label,
          readyState: t.readyState,
          enabled: t.enabled,
          muted: t.muted,
          settings: typeof t.getSettings === 'function' ? t.getSettings() : null,
        }));
        console.log('[agent-voice] getUserMedia OK, audioCtx.state=' + ctx.state, tracks);
        micSource = ctx.createMediaStreamSource(micStream);
        micAnalyser = ctx.createAnalyser();
        micAnalyser.fftSize = 128;
        micAnalyser.smoothingTimeConstant = 0.75;
        micSource.connect(micAnalyser);
      } catch (err) {
        console.error('[agent-voice] getUserMedia failed:', err && err.name, err && err.message, err);
        releaseMicStream();
      }
    }

    function releaseMicStream() {
      if (micStream) {
        micStream.getTracks().forEach((t) => t.stop());
        micStream = null;
      }
      micSource = null;
      micAnalyser = null;
    }

    // ─── Static Filler Backchanneling ────────────────────────
    async function loadFillerBuffer(url) {
      if (fillerBufferCache.has(url)) return fillerBufferCache.get(url);
      const ctx = ensureAudioContext();
      if (!ctx) return null;
      try {
        const resp = await fetch(url);
        if (!resp.ok) return null;
        const arr = await resp.arrayBuffer();
        const buf = await ctx.decodeAudioData(arr);
        fillerBufferCache.set(url, buf);
        return buf;
      } catch {
        return null;
      }
    }

    function stopFiller(fadeMs) {
      if (fillerTimer) {
        clearTimeout(fillerTimer);
        fillerTimer = null;
      }
      if (activeFillerSource && activeFillerGain && audioCtx) {
        const src = activeFillerSource;
        const gain = activeFillerGain;
        activeFillerSource = null;
        activeFillerGain = null;
        try {
          const now = audioCtx.currentTime;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(gain.gain.value, now);
          gain.gain.linearRampToValueAtTime(0.001, now + (fadeMs || 120) / 1000);
          setTimeout(() => { try { src.stop(); } catch {} }, (fadeMs || 120) + 20);
        } catch {
          try { src.stop(); } catch {}
        }
      }
    }

    function scheduleFiller(lang, expectedTurnId) {
      stopFiller(0);
      if (isMuted) return;
      // Only play pre-recorded zh/en fillers when the query is actually zh or en
      if (lang !== 'zh' && lang !== 'en') return;
      const list = FILLERS[lang];
      if (!list || !list.length) return;
      const pick = list[Math.floor(Math.random() * list.length)];
      // Warm cache immediately
      const bufPromise = loadFillerBuffer(pick);
      fillerTimer = setTimeout(async () => {
        fillerTimer = null;
        if (expectedTurnId !== turnId || state !== 'thinking' || isMuted) return;
        // Never interrupt the user with a filler if they resumed speaking!
        if (duplexActive && (duplexCapturing || duplexOnsetAt > 0)) return;
        const buf = await bufPromise;
        if (!buf || expectedTurnId !== turnId || state !== 'thinking' || !audioCtx || !masterGain) return;
        if (duplexActive && (duplexCapturing || duplexOnsetAt > 0)) return;
        const src = audioCtx.createBufferSource();
        const gain = audioCtx.createGain();
        gain.gain.value = 0.82;
        src.buffer = buf;
        src.connect(gain);
        gain.connect(masterGain);
        activeFillerSource = src;
        activeFillerGain = gain;
        src.onended = () => {
          if (activeFillerSource === src) {
            activeFillerSource = null;
            activeFillerGain = null;
          }
        };
        try { src.start(0); } catch {}
      }, 1600);
    }

    // ─── Speech Text Sanitizer & Sentence Chunker ────────────
    function cleanSpeechChunk(str) {
      return String(str || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/https?:\/\/\S+/g, ' ')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/\[\d+\]/g, '')
        .replace(/[*_~#|>]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function createSentenceChunker(onSentence) {
      let buffer = '';
      let emittedFirst = false;
      let inCodeFence = false;

      function feed(delta) {
        if (!delta) return;
        // Skip fenced code blocks
        const parts = delta.split('```');
        for (let i = 0; i < parts.length; i++) {
          if (i > 0) inCodeFence = !inCodeFence;
          if (!inCodeFence) buffer += parts[i];
        }
        drain(false);
      }

      function drain(flushAll) {
        while (true) {
          const trimmed = buffer.trim();
          if (!trimmed) { buffer = ''; return; }

          if (flushAll) {
            buffer = '';
            const clean = cleanSpeechChunk(trimmed);
            if (clean) {
              emittedFirst = true;
              onSentence(clean);
            }
            return;
          }

          // First chunk: emit at the first sentence end (>=18 chars) or non-numeric comma (>=40 chars)
          // for fast TTFA without fragmenting numbers like "120,000".
          // Subsequent chunks: group full sentences up to ~180 chars so a 4-5 sentence reply
          // needs only 2-3 smooth TTS calls instead of 12 choppy fragments!
          if (!emittedFirst) {
            let splitIdx = -1;
            for (let i = 18; i < buffer.length; i++) {
              const ch = buffer[i];
              if (/[。！？.!?\n]/.test(ch) && !(ch === '.' && /\d/.test(buffer[i + 1] || ''))) {
                splitIdx = i + 1;
                break;
              }
            }
            if (splitIdx === -1 && buffer.length >= 48) {
              for (let i = 34; i < buffer.length; i++) {
                const ch = buffer[i];
                if (/[，；;:]/.test(ch) || (ch === ',' && !/\d/.test(buffer[i + 1] || ''))) {
                  splitIdx = i + 1;
                  break;
                }
              }
            }
            if (splitIdx === -1) return;
            const slice = buffer.slice(0, splitIdx);
            buffer = buffer.slice(splitIdx);
            const clean = cleanSpeechChunk(slice);
            if (clean) {
              emittedFirst = true;
              onSentence(clean);
            }
            continue;
          }

          // Subsequent chunks: group ~95–140 chars so Edge TTS stays snappy (~0.8–1.2s)
          // while still preserving smooth multi-clause prosody.
          if (buffer.length < 95) return;
          let splitIdx = -1;
          for (let i = buffer.length - 1; i >= 45; i--) {
            const ch = buffer[i];
            if (/[。！？.!?\n]/.test(ch) && !(ch === '.' && /\d/.test(buffer[i + 1] || ''))) {
              splitIdx = i + 1;
              break;
            }
          }
          if (splitIdx === -1 && buffer.length >= 150) {
            for (let i = buffer.length - 1; i >= 80; i--) {
              const ch = buffer[i];
              if (/[，；;]/.test(ch) || (ch === ',' && !/\d/.test(buffer[i + 1] || ''))) {
                splitIdx = i + 1;
                break;
              }
            }
          }
          if (splitIdx === -1) return;

          const slice = buffer.slice(0, splitIdx);
          buffer = buffer.slice(splitIdx);
          const clean = cleanSpeechChunk(slice);
          if (clean) {
            onSentence(clean);
          }
        }
      }

      return {
        feed,
        flush: () => drain(true),
        reset: () => { buffer = ''; emittedFirst = false; inCodeFence = false; },
      };
    }

    // ─── Streaming Audio Queue (Prefetch max 2 + Web Audio) ──
    function createAudioQueue() {
      const items = [];
      let currentItem = null;
      let playing = false;
      let activeSource = null;
      let activeSourceGain = null;
      let streamFinished = false;
      let currentTurnId = 0;
      let pumpSeq = 0;
      let onAllFinished = null;
      let inFlightFetches = 0;
      const MAX_PREFETCH = 2;

      function reset(newTurnId, doneCb) {
        stop();
        currentTurnId = newTurnId;
        streamFinished = false;
        onAllFinished = doneCb || null;
      }

      function snapshotRemaining() {
        const out = [];
        if (currentItem && currentItem.text) {
          out.push({ text: currentItem.text, lang: currentItem.lang });
        }
        for (let i = 0; i < items.length; i++) {
          if (items[i] && items[i].text) {
            out.push({ text: items[i].text, lang: items[i].lang });
          }
        }
        return out;
      }

      function stop() {
        pumpSeq++;
        items.length = 0;
        currentItem = null;
        playing = false;
        streamFinished = false;
        inFlightFetches = 0;
        if (activeSource) {
          const srcToStop = activeSource;
          const gainToFade = activeSourceGain;
          activeSource = null;
          activeSourceGain = null;
          try {
            srcToStop.onended = null;
            if (gainToFade && audioCtx && audioCtx.state === 'running') {
              const now = audioCtx.currentTime;
              gainToFade.gain.cancelScheduledValues(now);
              gainToFade.gain.setValueAtTime(Math.max(0.0001, gainToFade.gain.value), now);
              gainToFade.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
              srcToStop.stop(now + 0.024);
            } else {
              srcToStop.stop();
            }
          } catch {
            try { srcToStop.stop(); } catch {}
          }
        }
        if (window.speechSynthesis) {
          try { window.speechSynthesis.cancel(); } catch {}
        }
      }

      function kickPrefetch() {
        for (let i = 0; i < items.length && inFlightFetches < MAX_PREFETCH; i++) {
          const it = items[i];
          if (!it.bufferPromise) {
            inFlightFetches++;
            it.bufferPromise = fetchTTSBuffer(it.text, it.lang, it.signal)
              .finally(() => {
                inFlightFetches = Math.max(0, inFlightFetches - 1);
                kickPrefetch();
              });
          }
        }
      }

      function enqueue(text, lang, signal) {
        if (!text || currentTurnId !== turnId) return;
        console.log('[agent-voice] TTS enqueue:', { lang, len: text.length, preview: text.slice(0, 40) });
        items.push({ text, lang, signal, bufferPromise: null });
        kickPrefetch();
        if (!playing) pump();
      }

      function markStreamFinished() {
        streamFinished = true;
        console.log('[agent-voice] TTS streamFinished, remaining queue=' + items.length + ', playing=' + playing);
        if (!playing && items.length === 0 && onAllFinished) {
          const cb = onAllFinished;
          onAllFinished = null;
          cb();
        }
      }

      async function fetchTTSBuffer(text, lang, signal) {
        const ctx = ensureAudioContext();
        if (!ctx) {
          console.warn('[agent-voice] TTS: no AudioContext, using speechSynthesis fallback');
          return { fallback: true, text, lang };
        }
        const cacheKey = text.length <= TTS_CACHE_MAX_CHARS ? ((lang || 'auto') + '::' + text) : '';
        if (cacheKey) {
          const cachedBuf = ttsCacheGet(cacheKey);
          if (cachedBuf) {
            console.log('[agent-voice] TTS cache HIT (0ms):', {
              lang,
              durationSec: Number(cachedBuf.duration.toFixed(2)),
              preview: text.slice(0, 30),
            });
            return { audioBuffer: cachedBuf, text, lang };
          }
        }
        for (let attempt = 1; attempt <= 2; attempt++) {
          const t0 = performance.now();
          const reqController = new AbortController();
          const reqTimeout = setTimeout(() => reqController.abort(), 9000);
          const onParentAbort = () => reqController.abort();
          if (signal) {
            if (signal.aborted) reqController.abort();
            else signal.addEventListener('abort', onParentAbort, { once: true });
          }
          try {
            const resp = await fetch(bridge.getBackend() + '/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text, language: lang }),
              signal: reqController.signal,
            });
            clearTimeout(reqTimeout);
            if (signal) signal.removeEventListener('abort', onParentAbort);
            const dt = Math.round(performance.now() - t0);
            if (resp.status === 204) {
              console.log('[agent-voice] TTS 204 empty (ms=' + dt + ')');
              return { empty: true };
            }
            if (!resp.ok) {
              console.warn('[agent-voice] TTS HTTP ' + resp.status + ' (attempt ' + attempt + ', ms=' + dt + ')');
              if (attempt === 1 && resp.status >= 500) {
                await new Promise((r) => setTimeout(r, 250));
                continue;
              }
              return { fallback: true, text, lang };
            }
            const provider = resp.headers.get('x-tts-provider') || 'unknown';
            const arr = await resp.arrayBuffer();
            if (!arr || !arr.byteLength) {
              console.warn('[agent-voice] TTS empty body (provider=' + provider + ')');
              return { empty: true };
            }
            // Copy ArrayBuffer before decodeAudioData (Safari/Chrome detach buffer on decode)
            const audioBuffer = await ctx.decodeAudioData(arr.slice(0));
            if (cacheKey) ttsCacheSet(cacheKey, audioBuffer);
            console.log('[agent-voice] TTS OK:', {
              provider,
              ms: dt,
              bytes: arr.byteLength,
              durationSec: Number(audioBuffer.duration.toFixed(2)),
              preview: text.slice(0, 30),
            });
            return { audioBuffer, text, lang };
          } catch (err) {
            clearTimeout(reqTimeout);
            if (signal) signal.removeEventListener('abort', onParentAbort);
            if (signal && signal.aborted) return { aborted: true };
            console.error('[agent-voice] TTS fetch/decode error (attempt ' + attempt + '):', err);
            if (attempt === 1) {
              await new Promise((r) => setTimeout(r, 250));
              continue;
            }
            return { fallback: true, text, lang };
          }
        }
        return { fallback: true, text, lang };
      }

      function playSpeechSynthesisFallback(text, lang) {
        return new Promise((resolve) => {
          if (isMuted || !window.speechSynthesis) { resolve(); return; }
          console.warn('[agent-voice] playing speechSynthesis fallback:', text.slice(0, 35));
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            clearTimeout(safetyTimer);
            resolve();
          };
          // Chrome speechSynthesis occasionally never fires onend — cap wait so queue never hangs!
          const maxWaitMs = Math.min(18000, Math.max(4000, text.length * 260));
          const safetyTimer = setTimeout(() => {
            console.warn('[agent-voice] speechSynthesis fallback timed out after ' + maxWaitMs + 'ms');
            try { window.speechSynthesis.cancel(); } catch {}
            done();
          }, maxWaitMs);
          try {
            const utter = new SpeechSynthesisUtterance(text);
            const bcp47 = {
              zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR',
              es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR',
              it: 'it-IT', ru: 'ru-RU', ar: 'ar-SA',
            };
            utter.lang = bcp47[lang] || lang || 'en-US';
            utter.rate = 1.05;
            utter.onend = done;
            utter.onerror = done;
            window.speechSynthesis.speak(utter);
          } catch {
            done();
          }
        });
      }

      async function pump() {
        if (playing) return;
        playing = true;
        const myTurn = currentTurnId;
        const myPump = ++pumpSeq;

        while (items.length > 0 && myTurn === turnId && myPump === pumpSeq) {
          kickPrefetch();
          const next = items.shift();
          currentItem = next;
          if (!next.bufferPromise) {
            next.bufferPromise = fetchTTSBuffer(next.text, next.lang, next.signal);
          }
          const result = await next.bufferPromise;
          if (myTurn !== turnId || myPump !== pumpSeq || !result || result.aborted || result.empty) {
            if (currentItem === next) currentItem = null;
            continue;
          }

          // Pre-Speech Clear Gate: only yield if user has CONFIRMED active speech capture (not a 16ms blip!)
          // IMPORTANT: save remaining items into pausedTurn so a noise blip right as the first chunk
          // finishes decoding NEVER silently destroys a completed bgJob/answer!
          if (duplexActive && duplexCapturing) {
            console.log('[agent-voice] Pre-Speech Clear Gate: user is actively capturing speech, yielding floor');
            const rem = snapshotRemaining();
            if (rem.length) {
              pausedTurn = { lang: (result && result.lang) || lastDetectedLang || 'zh', items: rem };
              console.log('[agent-voice] Saved pausedTurn at Pre-Speech Clear Gate:', rem.length);
            }
            if (activeThinkingUtterance && !pendingUtterance) {
              pendingUtterance = activeThinkingUtterance;
            }
            interruptTurn();
            return;
          }

          // First real audio is ready — fade out any thinking filler & lock in turn!
          // Also clear any stale pendingUtterance so a completed turn can NEVER leak into the next turn!
          activeThinkingUtterance = null;
          pendingUtterance = null;
          clearPendingGrace();
          fgHasSpoken = true;
          stopFiller(120);
          setState('speaking');
          appendSpokenCaption(result.text);

          if (result.audioBuffer && audioCtx && masterGain) {
            if (audioCtx.state === 'suspended') {
              try {
                await audioCtx.resume();
                console.log('[agent-voice] resumed suspended AudioContext before playback');
              } catch (err) {
                console.warn('[agent-voice] AudioContext.resume() failed:', err);
              }
            }
            console.log('[agent-voice] playing buffer:', {
              durationSec: Number(result.audioBuffer.duration.toFixed(2)),
              audioCtxState: audioCtx.state,
              muted: isMuted,
            });
            await new Promise((resolve) => {
              if (myTurn !== turnId || myPump !== pumpSeq) { resolve(); return; }
              if (activeSource) {
                try { activeSource.onended = null; activeSource.stop(); } catch {}
                activeSource = null;
              }
              const src = audioCtx.createBufferSource();
              const srcGain = audioCtx.createGain();
              srcGain.gain.setValueAtTime(1, audioCtx.currentTime);
              src.buffer = result.audioBuffer;
              src.connect(srcGain);
              srcGain.connect(masterGain);
              activeSource = src;
              activeSourceGain = srcGain;
              src.onended = () => {
                if (activeSource === src) {
                  activeSource = null;
                  activeSourceGain = null;
                }
                resolve();
              };
              try { src.start(0); } catch (err) {
                console.error('[agent-voice] AudioBufferSourceNode.start error:', err);
                resolve();
              }
            });
          } else if (result.fallback) {
            if (myTurn === turnId && myPump === pumpSeq) {
              await playSpeechSynthesisFallback(result.text, result.lang);
            }
          }
          if (currentItem === next) currentItem = null;
        }

        // Only clear shared playback flags if THIS pump is still the active one!
        // Prevents a stale aborted pump from wiping `playing = false` on a newer turn
        // and accidentally spawning a second overlapping pump.
        if (myPump === pumpSeq && myTurn === currentTurnId) {
          currentItem = null;
          playing = false;
          if (myTurn === turnId && streamFinished && items.length === 0 && onAllFinished) {
            const cb = onAllFinished;
            onAllFinished = null;
            cb();
          }
        }
      }

      return { reset, stop, enqueue, markStreamFinished, snapshotRemaining };
    }

    const audioQueue = createAudioQueue();

    // ─── UI State Helpers ────────────────────────────────────
    function setState(next) {
      state = next;
      stage.dataset.state = next;
      const labels = {
        idle: 'READY',
        listening: 'LISTENING',
        thinking: 'THINKING',
        speaking: 'SPEAKING',
      };
      const hints = {
        idle: duplexEnabled && duplexActive
          ? 'DUPLEX LIVE · JUST SPEAK'
          : (hasAnySpeechInput() ? 'TAP TO SPEAK' : 'TYPE BELOW'),
        listening: 'TAP TO SEND',
        thinking: duplexEnabled && duplexActive ? 'SPEAK OR TAP TO INTERRUPT' : 'TAP TO INTERRUPT',
        speaking: duplexEnabled && duplexActive ? 'SPEAK OR TAP TO INTERRUPT' : 'TAP TO INTERRUPT',
      };
      stateLabelEl.textContent = labels[next] || 'READY';
      orbHintEl.textContent = hints[next] || '';
      bridge.setStatus(labels[next] || 'Ready', next === 'idle' ? '' : 'active');
    }

    function setCaption(text, dim) {
      spokenCaptionAccum = '';
      captionEl.textContent = text || '';
      captionEl.className = 'ac-voice-caption' + (dim ? ' dim' : '');
    }

    function appendSpokenCaption(chunk) {
      const piece = (chunk || '').trim();
      if (!piece) return;
      if (!spokenCaptionAccum) {
        spokenCaptionAccum = piece;
      } else {
        const isCjk = /[\u4e00-\u9fff\u3040-\u30ff]/.test(spokenCaptionAccum.slice(-2) + piece.slice(0, 2));
        spokenCaptionAccum = isCjk ? (spokenCaptionAccum + piece) : (spokenCaptionAccum + ' ' + piece);
      }
      captionEl.textContent = spokenCaptionAccum;
      captionEl.className = 'ac-voice-caption';
      captionEl.scrollTop = captionEl.scrollHeight;
    }

    function setUserCaption(text) {
      if (!userCaptionEl) return;
      const clean = (text || '').trim();
      if (!clean) {
        userCaptionEl.textContent = '';
        userCaptionEl.classList.remove('visible');
        return;
      }
      const isZh = /[\u4e00-\u9fff]/.test(clean) || resolveRecognitionLang().startsWith('zh');
      userCaptionEl.textContent = (isZh ? '你：' : 'You: ') + clean;
      userCaptionEl.title = clean;
      userCaptionEl.classList.add('visible');
    }

    function updateBgPill() {
      if (!bgPillEl || !bgPillTextEl) return;
      if (bgJob && bgJob.status === 'running') {
        const isZh = (bgJob.lang || resolveRecognitionLang()).startsWith('zh');
        const label = (bgJob.displayQuery || bgJob.query || '').slice(0, 32);
        bgPillTextEl.textContent = (isZh ? '后台检索中：' : 'Looking up: ') + label;
        bgPillEl.classList.add('visible');
      } else {
        bgPillEl.classList.remove('visible');
        bgPillTextEl.textContent = '';
      }
    }

    function updateReplayBtn() {
      if (!replayBtn) return;
      replayBtn.disabled = !(lastAnswer && lastAnswer.text);
    }

    function renderStarters() {
      if (!startersEl) return;
      if (hasSentFirstVoiceTurn) {
        startersEl.classList.add('hidden');
        return;
      }
      const isZh = resolveRecognitionLang().startsWith('zh');
      const items = isZh
        ? ['介绍一下 Simon', '为什么从建筑转 AI？', '他写过哪些恐怖小说？']
        : ['Introduce Simon', 'Architecture to AI story', 'Recent AI Agent projects'];
      startersEl.innerHTML = '';
      items.forEach((label) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ac-voice-starter-chip';
        btn.textContent = label;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          ensureAudioContext();
          submitVoiceQuery(label, isZh ? 'zh' : 'en');
        });
        startersEl.appendChild(btn);
      });
      startersEl.classList.remove('hidden');
    }

    function hideStarters() {
      hasSentFirstVoiceTurn = true;
      if (startersEl) startersEl.classList.add('hidden');
    }

    function renderSources(sources, meta) {
      sourcesEl.innerHTML = '';
      if (!Array.isArray(sources) || !sources.length) return;
      const isZh = meta && meta.language === 'zh';
      sources.forEach((s, i) => {
        const chip = document.createElement('button');
        chip.className = 'ac-source-chip ac-source-chip-' + (s.kind || 'output');
        chip.type = 'button';
        chip.textContent = String(i + 1);
        chip.title = s.title;
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          bridge.openSourcePopup(s, i + 1, isZh);
        });
        sourcesEl.appendChild(chip);
      });
    }

    // ─── Interrupt (Barge-in) ────────────────────────────────
    function clearPendingGrace() {
      if (pendingGraceTimer) {
        clearTimeout(pendingGraceTimer);
        pendingGraceTimer = null;
      }
    }

    function clearBgAckTimer() {
      if (bgAckTimer) {
        clearTimeout(bgAckTimer);
        bgAckTimer = null;
      }
    }

    function scheduleBgAck(ack, ackKey, lang, expectedJobId, myTurn) {
      clearBgAckTimer();
      const chosenAck = pickAckPhrase(ackKey, ack, lang);
      if (!chosenAck) return;
      bgAckTimer = setTimeout(() => {
        bgAckTimer = null;
        if (!voiceModeActive || myTurn !== turnId) return;
        if (!bgJob || bgJob.id !== expectedJobId || bgJob.status !== 'running') return;
        if (isFgBusy()) return;
        console.log('[agent-voice] bgJob taking >1.0s -> speaking fast ack:', { ackKey, chosenAck });
        speakTextImmediate(chosenAck, lang, myTurn, () => {
          finishFgAndMaybeDeliverBg(lang, myTurn, { keepThinkingIfBgRunning: true });
        });
      }, 1000);
    }

    function cancelBgJob() {
      clearBgAckTimer();
      if (!bgJob) {
        updateBgPill();
        return;
      }
      bgJob.status = 'cancelled';
      if (bgJob.abort) {
        try { bgJob.abort.abort(); } catch {}
      }
      bgJob = null;
      updateBgPill();
    }

    function interruptTurn() {
      turnId++;
      activeThinkingUtterance = null;
      fgHasSpoken = false;
      clearBgAckTimer();
      stopFiller(0);
      audioQueue.stop();
      if (sttAbort) {
        try { sttAbort.abort(); } catch {}
        sttAbort = null;
      }
      if (turnAbort) {
        turnAbort.abort();
        turnAbort = null;
      }
    }

    function recoverAfterFalseAlarm(fallbackMsg) {
      if (!voiceModeActive) return;
      if (pendingUtterance) {
        const toSend = pendingUtterance;
        pendingUtterance = null;
        console.log('[agent-voice] False alarm recovery -> submitting pendingUtterance');
        submitVoiceQuery(toSend.text, toSend.lang);
        return;
      }
      if (bgJob && bgJob.status === 'ready' && !bgJob.wasLiveStreamed) {
        pausedTurn = null;
        console.log('[agent-voice] False alarm recovery -> delivering ready bgJob #' + bgJob.id);
        maybeDeliverBgResult(true);
        return;
      }
      if (pausedTurn && Array.isArray(pausedTurn.items) && pausedTurn.items.length) {
        const toResume = pausedTurn;
        pausedTurn = null;
        // If a live-streamed bgJob finished while paused, append only its unsent tail instead of replaying from char 0!
        let extraTail = '';
        if (bgJob && bgJob.wasLiveStreamed && bgJob.status === 'ready') {
          const sentOffset = Math.max(0, bgJob.enqueuedSourceChars || 0);
          extraTail = (bgJob.resultText || '').slice(sentOffset).trim();
          bgJob = null;
          updateBgPill();
        }
        console.log('[agent-voice] False alarm recovery -> resuming paused TTS items:', toResume.items.length, 'extraTailChars=' + extraTail.length);
        interruptTurn();
        const myTurn = turnId;
        turnAbort = new AbortController();
        const signal = turnAbort.signal;
        audioQueue.reset(myTurn, () => {
          finishFgAndMaybeDeliverBg(toResume.lang, myTurn);
        });
        for (let i = 0; i < toResume.items.length; i++) {
          audioQueue.enqueue(toResume.items[i].text, toResume.items[i].lang, signal);
        }
        if (extraTail) {
          const tailChunker = createSentenceChunker((sentence) => {
            if (myTurn !== turnId) return;
            audioQueue.enqueue(sentence, toResume.lang, signal);
          });
          tailChunker.feed(extraTail);
          tailChunker.flush();
        }
        audioQueue.markStreamFinished();
        return;
      }
      if (bgJob && bgJob.status === 'ready') {
        console.log('[agent-voice] False alarm recovery -> delivering ready bgJob #' + bgJob.id);
        maybeDeliverBgResult(true);
        return;
      }

      if (bgJob && bgJob.status === 'running') {
        setState('thinking');
        const isZh = resolveRecognitionLang().startsWith('zh');
        setCaption(isZh ? '还在整理刚才的资料…' : 'Still pulling up your answer…', true);
        return;
      }
      setState('idle');
      if (fallbackMsg) setCaption(fallbackMsg, true);
    }

    function isFgBusy() {
      return state === 'speaking' || state === 'listening' || duplexCapturing;
    }

    function finishFgAndMaybeDeliverBg(lang, myTurn, opts) {
      if (myTurn !== turnId || !voiceModeActive) return;
      const keepThinkingIfBgRunning = !!(opts && opts.keepThinkingIfBgRunning);
      duplexCooldownUntil = performance.now() + 280;
      duplexOnsetAt = 0;
      duplexBargeAt = 0;
      if (bgJob && bgJob.status === 'ready') {
        maybeDeliverBgResult();
        return;
      }
      if (keepThinkingIfBgRunning && bgJob && bgJob.status === 'running') {
        setState('thinking');
        const isZh = (lang || resolveRecognitionLang()).startsWith('zh');
        setCaption(isZh ? '还在整理刚才的资料…' : 'Still pulling up your answer…', true);
        return;
      }
      setState('idle');
      if (!spokenCaptionAccum && duplexEnabled && duplexActive) {
        const isZh = (lang || resolveRecognitionLang()).startsWith('zh');
        setCaption(
          isZh ? '全双工监听中，随时开口说话…' : 'Duplex live — just speak anytime…',
          true
        );
      }
    }

    function speakTextImmediate(text, lang, myTurn, onDone) {
      const clean = (text || '').trim();
      if (!clean || myTurn !== turnId || !voiceModeActive) {
        if (onDone) onDone();
        return;
      }
      turnAbort = new AbortController();
      const signal = turnAbort.signal;
      const chunker = createSentenceChunker((sentence) => {
        if (myTurn !== turnId) return;
        audioQueue.enqueue(sentence, lang, signal);
      });
      audioQueue.reset(myTurn, () => {
        if (onDone) onDone();
      });
      chunker.feed(clean);
      chunker.flush();
      audioQueue.markStreamFinished();
    }

    function maybeDeliverBgResult(force) {
      if (!bgJob || bgJob.status !== 'ready' || !voiceModeActive) return false;
      if (!force && isFgBusy()) return false;
      clearBgAckTimer();
      const job = bgJob;
      bgJob = null;
      updateBgPill();
      if (job.hadForegroundDetour) playEarcon('ready');
      const text = (job.resultText || '').trim();
      if (!text) {
        setState('idle');
        return false;
      }
      interruptTurn();
      const myTurn = turnId;
      const resolvedLang = job.resultLang || job.lang || 'auto';
      const isZh = resolvedLang === 'zh' || (resolvedLang === 'auto' && /[\u4e00-\u9fff]/.test(text));
      const spokenText = job.hadForegroundDetour
        ? (isZh ? ('刚才帮你查的问题有结果了。' + text) : ('By the way, I have the answer to your earlier question. ' + text))
        : text;
      console.log('[agent-voice] Delivering completed bgJob seamlessly:', {
        jobId: job.id,
        detour: !!job.hadForegroundDetour,
        chars: spokenText.length,
      });
      lastAnswer = {
        text,
        lang: resolvedLang,
        sources: job.resultSources || [],
        meta: job.resultMeta || null,
      };
      updateReplayBtn();
      sourcesEl.innerHTML = '';
      if (job.resultSources && job.resultSources.length) {
        renderSources(job.resultSources, job.resultMeta);
      }
      speakTextImmediate(spokenText, resolvedLang, myTurn, () => {
        finishFgAndMaybeDeliverBg(resolvedLang, myTurn);
      });
      return true;
    }

    function launchBgJob(searchQuery, displayQuery, resolvedLang, routeHint) {
      cancelBgJob();
      const jobId = ++bgJobSeq;
      const abort = new AbortController();
      const job = {
        id: jobId,
        query: searchQuery,
        displayQuery: displayQuery || searchQuery,
        lang: resolvedLang,
        startedAt: performance.now(),
        status: 'running',
        abort,
        resultText: '',
        resultSources: [],
        resultMeta: null,
        resultLang: resolvedLang,
        hadForegroundDetour: false,
        streamActive: false,
        wasLiveStreamed: false,
        enqueuedSourceChars: 0,
        streamInterrupted: false,
        streamTurn: 0,
        chunker: null,
        firstChunkMs: null,
      };
      bgJob = job;
      updateBgPill();
      console.log('[agent-voice] Launched decoupled bgJob:', { jobId, routeHint, query: searchQuery });

      if (typeof bridge.runBgVoiceQuery !== 'function') {
        console.warn('[agent-voice] bridge.runBgVoiceQuery unavailable');
        bgJob = null;
        return null;
      }
      bridge.runBgVoiceQuery(searchQuery, {
        displayQuery: job.displayQuery,
        language: resolvedLang,
        routeHint,
        signal: abort.signal,
        onSources: (sources, meta) => {
          if (!bgJob || bgJob.id !== jobId) return;
          job.resultSources = sources;
          job.resultMeta = meta;
          if (job.streamActive && job.streamTurn === turnId && sources && sources.length) {
            sourcesEl.innerHTML = '';
            renderSources(sources, meta);
          }
        },
        onChunk: (delta, chunkLang) => {
          if (!bgJob || bgJob.id !== jobId || job.status === 'cancelled' || !delta) return;
          if (job.firstChunkMs === null) {
            job.firstChunkMs = Math.round(performance.now() - job.startedAt);
            console.log('[agent-voice] bgJob first SSE chunk:', { jobId, firstChunkMs: job.firstChunkMs });
          }
          job.resultText += delta;
          if (chunkLang) job.resultLang = chunkLang;
          if (!voiceModeActive) return;

          if (job.streamActive) {
            if (job.streamTurn === turnId && job.chunker) {
              job.chunker.feed(delta);
              job.enqueuedSourceChars = job.resultText.length;
            } else {
              // Foreground barged in mid-stream: buffer remaining text without hijacking speaker
              job.streamActive = false;
              job.streamInterrupted = true;
            }
            return;
          }

          if (!job.streamInterrupted && !job.hadForegroundDetour && !isFgBusy()) {
            // Foreground is free! Cancel delayed ack and start streaming TTS immediately.
            clearBgAckTimer();
            interruptTurn();
            const myTurn = turnId;
            const jobLang = job.resultLang || job.lang || resolvedLang;
            job.streamTurn = myTurn;
            job.streamActive = true;
            job.wasLiveStreamed = true;
            turnAbort = new AbortController();
            const streamSignal = turnAbort.signal;
            sourcesEl.innerHTML = '';
            if (job.resultSources && job.resultSources.length) {
              renderSources(job.resultSources, job.resultMeta);
            }
            job.chunker = createSentenceChunker((sentence) => {
              if (job.streamTurn !== turnId) return;
              audioQueue.enqueue(sentence, jobLang, streamSignal);
            });
            audioQueue.reset(myTurn, () => {
              if (job.streamTurn !== turnId) return;
              if (bgJob && bgJob.id === jobId) {
                bgJob = null;
                updateBgPill();
              }
              finishFgAndMaybeDeliverBg(jobLang, myTurn);
            });
            console.log('[agent-voice] bgJob streaming TTS live:', { jobId, firstChunkMs: job.firstChunkMs });
            job.chunker.feed(job.resultText);
            job.enqueuedSourceChars = job.resultText.length;
          }
        },
        onRollback: () => {
          if (!bgJob || bgJob.id !== jobId) return;
          job.resultText = '';
          if (job.streamActive && job.streamTurn === turnId && job.chunker) {
            job.chunker.reset();
          }
        },
        onComplete: (fullText, meta) => {
          if (!bgJob || bgJob.id !== jobId || job.status === 'cancelled') return;
          clearBgAckTimer();
          job.resultText = fullText || job.resultText || '';
          job.resultLang = (meta && meta.language) || job.resultLang || resolvedLang;
          if (job.resultText.trim()) {
            lastAnswer = {
              text: job.resultText.trim(),
              lang: job.resultLang,
              sources: job.resultSources || [],
              meta: job.resultMeta || null,
            };
            updateReplayBtn();
          }
          console.log('[agent-voice] bgJob ready:', {
            jobId,
            firstChunkMs: job.firstChunkMs,
            elapsedMs: Math.round(performance.now() - job.startedAt),
            chars: job.resultText.length,
            streamedLive: !!(job.streamActive && job.streamTurn === turnId),
            fgState: state,
          });
          if (job.streamActive && job.streamTurn === turnId && job.chunker) {
            job.status = 'delivering';
            job.chunker.flush();
            audioQueue.markStreamFinished();
            return;
          }
          job.streamActive = false;
          job.status = 'ready';
          updateBgPill();
          if (!isFgBusy()) {
            maybeDeliverBgResult();
          }
        },
        onError: (err, info) => {
          if (!bgJob || bgJob.id !== jobId) return;
          if (info && info.cancelled) return;
          clearBgAckTimer();
          console.error('[agent-voice] bgJob error:', err);
          const wasLive = job.streamActive && job.streamTurn === turnId;
          bgJob = null;
          updateBgPill();
          if (wasLive) {
            audioQueue.stop();
          }
          if (!isFgBusy() || wasLive) {
            setState('idle');
            const isZh = resolvedLang === 'zh';
            setCaption(isZh ? '后台检索失败，请重试。' : 'Background lookup failed — please retry.', true);
          }
        },
      });
      return job;
    }

    function sendForegroundVoiceQuery(trimmed, resolvedLang, queryLang, routeHint, useFallbackFiller) {
      const myTurn = turnId;
      turnAbort = new AbortController();
      const signal = turnAbort.signal;
      fgHasSpoken = false;

      sourcesEl.innerHTML = '';
      activeThinkingUtterance = { text: trimmed, lang: resolvedLang };
      setState('thinking');
      setCaption(
        routeHint === 'persona_only'
          ? (queryLang === 'zh' ? '正在组织回答…' : 'Thinking…')
          : (queryLang === 'zh' ? '正在整理回答…' : 'Looking that up…'),
        true
      );
      if (useFallbackFiller) scheduleFiller(resolvedLang, myTurn);

      const chunker = createSentenceChunker((sentence) => {
        if (myTurn !== turnId) return;
        audioQueue.enqueue(sentence, resolvedLang, signal);
      });

      audioQueue.reset(myTurn, () => {
        finishFgAndMaybeDeliverBg(queryLang, myTurn);
      });

      let fgFullText = '';
      let fgSources = [];
      let fgMeta = null;
      bridge.sendVoiceQuery(trimmed, {
        signal,
        language: resolvedLang,
        routeHint: routeHint || undefined,
        hasSpoken: () => fgHasSpoken,
        onTransient: (msg) => {
          if (myTurn === turnId && state === 'thinking' && routeHint !== 'persona_only') {
            setCaption(msg, true);
          }
        },
        onSources: (sources, meta) => {
          if (myTurn === turnId) {
            fgSources = sources || [];
            fgMeta = meta || null;
            renderSources(sources, meta);
          }
        },
        onChunk: (delta) => {
          if (myTurn === turnId) {
            fgFullText += delta || '';
            chunker.feed(delta);
          }
        },
        onRollback: () => {
          if (myTurn === turnId) {
            fgFullText = '';
            chunker.reset();
          }
        },
        onDone: () => {
          if (myTurn !== turnId) return;
          if (fgFullText.trim()) {
            lastAnswer = {
              text: fgFullText.trim(),
              lang: resolvedLang,
              sources: fgSources,
              meta: fgMeta,
            };
            updateReplayBtn();
          }
          chunker.flush();
          audioQueue.markStreamFinished();
        },
        onError: (_err, info) => {
          if (myTurn !== turnId) return;
          stopFiller(0);
          audioQueue.stop();
          if (!info || !info.cancelled) {
            setState('idle');
            setCaption(queryLang === 'zh' ? '连接中断，点击流体球重试。' : 'Connection lost. Tap the orb to retry.', true);
          }
        },
      });
    }

    function isLikelyIncompleteUtterance(text) {
      const s = (text || '').trim();
      if (!s) return false;
      // Trailing comma, ellipsis, colon, dash strongly signals mid-sentence pause
      if (/[，,、；;:\-—…]$/.test(s)) return true;
      // Strip trailing period that Whisper sometimes inserts on a hesitant pause
      const bare = s.replace(/[。.]+$/, '').trim();
      if (!bare) return false;
      // Chinese incomplete clause endings / fillers
      if (/(然后|但是|不过|所以|因为|如果|虽然|就是|那个|关于|比如|还有|以及|或者|并且|而且|嗯|呃|我想问|我想知道|请问|的话|的|在|跟|和|对)$/.test(bare)) {
        return true;
      }
      // English / Romance incomplete clause endings / hesitation words
      if (/\b(and|but|so|because|if|when|where|while|although|about|like|um|uh|er|hmm|well|to|for|with|or|that|which|who|what|how|why|et|mais|donc|parce|y|pero|porque)$/i.test(bare)) {
        return true;
      }
      return false;
    }

    function mergeUtterances(prevText, nextText) {
      const a = (prevText || '').trim();
      const b = (nextText || '').trim();
      if (!a) return b;
      if (!b) return a;
      const isCjk = /[\u4e00-\u9fff\u3040-\u30ff]/.test(a);
      if (isCjk) {
        return /[，,。！？.!?\s]$/.test(a) ? a + b : a + '，' + b;
      }
      return a + ' ' + b;
    }

    // ─── Send Voice Query ────────────────────────────────────
    function detectClientScriptLang(text) {
      if (/[\u3040-\u30ff\u31f0-\u31ff]/.test(text)) return 'ja';
      if (/[\uac00-\ud7af\u1100-\u11ff]/.test(text)) return 'ko';
      const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
      const latinCount = (text.match(/[A-Za-z]/g) || []).length;
      if (cjkCount >= Math.max(1, latinCount * 0.25)) return 'zh';
      if (/[\u0400-\u04ff]/.test(text)) return 'ru';
      if (/[\u0600-\u06ff]/.test(text)) return 'ar';
      return 'auto';
    }

    async function submitVoiceQuery(query, detectedLang, precomputedRoute) {
      const trimmed = (query || '').trim();
      if (!trimmed) {
        setState('idle');
        return;
      }
      stopListening();
      interruptTurn();

      const myTurn = turnId;
      const resolvedLang = (langPref !== 'auto' ? langPref : null)
        || (detectedLang && detectedLang !== 'auto' ? detectedLang : null)
        || detectClientScriptLang(trimmed);
      const queryLang = resolvedLang === 'auto' ? 'en' : resolvedLang;
      if (resolvedLang !== 'auto') lastDetectedLang = resolvedLang;

      hideStarters();
      duplexLastActivityAt = performance.now();
      setUserCaption(trimmed);
      setState('thinking');
      setCaption(queryLang === 'zh' ? '正在理解…' : 'Thinking…', true);

      // Call semantic voice router unless /voice-turn already returned a precomputed route!
      let route = precomputedRoute || null;
      if (!route) {
        try {
          const routerPayload = {
            query: trimmed,
            language: resolvedLang,
            history: typeof bridge.getHistory === 'function' ? bridge.getHistory() : [],
            active_bg_job: (bgJob && (bgJob.status === 'running' || bgJob.status === 'ready'))
              ? {
                  query: bgJob.query,
                  status: bgJob.status,
                  elapsed_ms: Math.round(performance.now() - bgJob.startedAt),
                }
              : null,
          };
          const t0 = performance.now();
          const rCtrl = new AbortController();
          const rTimer = setTimeout(() => rCtrl.abort(), 3200);
          const resp = await fetch(bridge.getBackend() + '/voice-route', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(routerPayload),
            signal: rCtrl.signal,
          });
          clearTimeout(rTimer);
          if (myTurn !== turnId || !voiceModeActive) return;
          if (!resp.ok) throw new Error('voice-route HTTP ' + resp.status);
          route = await resp.json();
          console.log('[agent-voice] /voice-route OK:', Math.round(performance.now() - t0) + 'ms', route);
        } catch (err) {
          console.warn('[agent-voice] /voice-route failed, falling back to direct /chat:', err);
          if (myTurn !== turnId || !voiceModeActive) return;
          sendForegroundVoiceQuery(trimmed, resolvedLang, queryLang, null, true);
          return;
        }
      }

      const intent = route && route.intent ? String(route.intent) : 'check_kb';
      const ack = route && typeof route.ack === 'string' ? route.ack.trim() : '';
      const ackKey = route && typeof route.ack_key === 'string' ? route.ack_key.trim() : '';
      const searchQuery = (route && typeof route.search_query === 'string' && route.search_query.trim())
        ? route.search_query.trim()
        : trimmed;

      // 1. Direct persona / self-intro / high-level resume: ZERO KB, ZERO static filler
      if (intent === 'persona_only') {
        if (bgJob && bgJob.status === 'ready') cancelBgJob();
        sendForegroundVoiceQuery(trimmed, resolvedLang, queryLang, 'persona_only', false);
        return;
      }

      // 2. Quick conversational ping / mic check / thanks: speak ack directly (~0.5s total!)
      if (intent === 'chat') {
        if (ack) {
          if (typeof bridge.appendVoiceTurn === 'function') {
            bridge.appendVoiceTurn(trimmed, ack);
          }
          speakTextImmediate(ack, resolvedLang, myTurn, () => {
            finishFgAndMaybeDeliverBg(queryLang, myTurn);
          });
        } else {
          sendForegroundVoiceQuery(trimmed, resolvedLang, queryLang, 'persona_only', false);
        }
        return;
      }

      // 2.5. Background answer is ALREADY ready and user asked for progress/results -> speak immediately!
      if (intent === 'deliver_bg' && bgJob && bgJob.status === 'ready') {
        maybeDeliverBgResult(true);
        return;
      }

      // 2.6. User didn't hear the last answer or asked to repeat it -> replay verbatim immediately!
      if (intent === 'repeat_last') {
        if (bgJob && bgJob.status === 'ready') {
          maybeDeliverBgResult(true);
          return;
        }
        if (lastAnswer && lastAnswer.text) {
          console.log('[agent-voice] Replaying lastAnswer verbatim:', lastAnswer.text.slice(0, 40));
          sourcesEl.innerHTML = '';
          if (lastAnswer.sources && lastAnswer.sources.length) {
            renderSources(lastAnswer.sources, lastAnswer.meta);
          }
          speakTextImmediate(lastAnswer.text, lastAnswer.lang || resolvedLang, myTurn, () => {
            finishFgAndMaybeDeliverBg(lastAnswer.lang || queryLang, myTurn);
          });
          return;
        }
        // Fallback: pull latest assistant text from chat history if available
        const hist = typeof bridge.getHistory === 'function' ? bridge.getHistory() : [];
        const prevAssistant = [...hist].reverse().find((m) => m && m.role === 'assistant' && m.content && m.content.trim());
        if (prevAssistant) {
          speakTextImmediate(prevAssistant.content.trim(), resolvedLang, myTurn, () => {
            finishFgAndMaybeDeliverBg(queryLang, myTurn);
          });
          return;
        }
        const noPrev = queryLang === 'zh' ? '前面还没有可重播的回答，你可以直接再问我一次。' : "I don't have a previous answer to repeat yet — feel free to ask again.";
        speakTextImmediate(noPrev, resolvedLang, myTurn, () => {
          finishFgAndMaybeDeliverBg(queryLang, myTurn);
        });
        return;
      }

      // 3. Interrupt complaining about thinking/wait time while bgJob runs:
      // keep bgJob alive, NEVER concatenate queries! (If bgJob finished meanwhile, deliver it!)
      if (intent === 'interrupt_meta') {
        if (bgJob && bgJob.status === 'ready') {
          maybeDeliverBgResult(true);
          return;
        }
        if (bgJob && bgJob.status === 'running') {
          const reply = pickAckPhrase(ackKey || 'still_checking', ack, resolvedLang) || (queryLang === 'zh' ? '还在帮你查刚才的问题，马上就好。' : 'Still checking that for you — almost ready.');
          if (typeof bridge.appendVoiceTurn === 'function') {
            bridge.appendVoiceTurn(trimmed, reply);
          }
          speakTextImmediate(reply, resolvedLang, myTurn, () => {
            finishFgAndMaybeDeliverBg(queryLang, myTurn, { keepThinkingIfBgRunning: true });
          });
          return;
        }
        sendForegroundVoiceQuery(trimmed, resolvedLang, queryLang, 'persona_only', false);
        return;
      }

      // 4. Cancel active background search
      if (intent === 'cancel_bg') {
        cancelBgJob();
        const reply = ack || (queryLang === 'zh' ? '好，那就不查了。' : 'Okay, dropped that lookup.');
        if (typeof bridge.appendVoiceTurn === 'function') {
          bridge.appendVoiceTurn(trimmed, reply);
        }
        speakTextImmediate(reply, resolvedLang, myTurn, () => {
          finishFgAndMaybeDeliverBg(queryLang, myTurn);
        });
        return;
      }

      // 5. Genuine continuation/refinement of the active background question
      if (intent === 'continue_prev' && bgJob && bgJob.status === 'running') {
        const merged = searchQuery !== trimmed ? searchQuery : mergeUtterances(bgJob.query, trimmed);
        launchBgJob(merged, merged, resolvedLang, 'hybrid');
        if (ack) {
          speakTextImmediate(ack, resolvedLang, myTurn, () => {
            finishFgAndMaybeDeliverBg(queryLang, myTurn, { keepThinkingIfBgRunning: true });
          });
        } else {
          setState('thinking');
          setCaption(queryLang === 'zh' ? '已补充条件，继续帮你查…' : 'Got it — updating the lookup…', true);
        }
        return;
      }

      // 6. Unrelated question while bgJob is busy: answer quick question in foreground,
      // then seamlessly deliver the completed bgJob afterwards!
      if (intent === 'new_topic_while_busy' && bgJob && bgJob.status === 'running') {
        if (route && route.search_query && route.search_query.trim()) {
          // New question itself needs retrieval — replace stale bgJob
          launchBgJob(route.search_query.trim(), trimmed, resolvedLang, 'hybrid');
          if (ack) {
            speakTextImmediate(ack, resolvedLang, myTurn, () => {
              finishFgAndMaybeDeliverBg(queryLang, myTurn, { keepThinkingIfBgRunning: true });
            });
          }
          return;
        }
        bgJob.hadForegroundDetour = true;
        sendForegroundVoiceQuery(trimmed, resolvedLang, queryLang, 'persona_only', false);
        return;
      }

      // 7. check_kb / check_web: launch decoupled non-abortable bgJob!
      // Delay ack by ~1.2s so fast lookups speak the real answer directly without getting blocked.
      const routeHint = intent === 'check_web' ? 'web' : 'hybrid';
      const newJob = launchBgJob(searchQuery, trimmed, resolvedLang, routeHint);
      setState('thinking');
      setCaption(queryLang === 'zh' ? '正在查资料…' : 'Checking sources…', true);
      if ((ack || ackKey) && newJob) {
        scheduleBgAck(ack, ackKey || (intent === 'check_web' ? 'check_web' : 'check_kb'), resolvedLang, newJob.id, myTurn);
      }
    }

    // ─── Speech Recognition (STT) ────────────────────────────
    function resolveRecognitionLang() {
      const map = { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR', es: 'es-ES', fr: 'fr-FR' };
      if (langPref !== 'auto' && map[langPref]) return map[langPref];
      return map[lastDetectedLang] || 'en-US';
    }

    function canUseBackendSTT() {
      const h = bridge.getHealth && bridge.getHealth();
      return !!(
        h && h.stt && h.stt.available &&
        typeof window.MediaRecorder === 'function' &&
        navigator.mediaDevices && navigator.mediaDevices.getUserMedia
      );
    }

    function hasAnySpeechInput() {
      return canUseBackendSTT() || !!SpeechRec;
    }

    function stopRecorderVad() {
      if (recorderVadRaf) {
        cancelAnimationFrame(recorderVadRaf);
        recorderVadRaf = 0;
      }
    }

    function stopListening() {
      isFinishingSpeech = false;
      speechActivityLevel = 0;
      if (silenceCommitTimer) {
        clearTimeout(silenceCommitTimer);
        silenceCommitTimer = null;
      }
      if (manualStopTimer) {
        clearTimeout(manualStopTimer);
        manualStopTimer = null;
      }
      stopRecorderVad();
      if (mediaRecorder) {
        recorderCancelled = true;
        const mr = mediaRecorder;
        mediaRecorder = null;
        try { if (mr.state !== 'inactive') mr.stop(); } catch {}
        releaseMicStream();
      }
      if (recognition) {
        const rec = recognition;
        recognition = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.onspeechstart = null;
        rec.onspeechend = null;
        rec.onsoundstart = null;
        try { rec.abort(); } catch { try { rec.stop(); } catch {} }
      }
    }

    /**
     * Graceful stop when user taps "TAP TO SEND":
     * - For MediaRecorder: stops recording so `onstop` uploads and transcribes.
     * - For Web Speech API: calls `rec.stop()` WITHOUT detaching `onresult`/`onend`,
     *   so pending speech flushes instead of being discarded!
     */
    // ─── Full-Duplex Continuous Mic + 16kHz WAV + Voice Barge-in ─
    function sampleVoiceBandLevel(analyser) {
      if (!analyser || !audioCtx) return 0;
      const arr = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(arr);
      // Human speech formant band (~350Hz - 3400Hz) rejects low fan rumble & high hiss
      const binHz = audioCtx.sampleRate / analyser.fftSize;
      const startBin = Math.max(1, Math.floor(300 / binHz));
      const endBin = Math.min(arr.length - 1, Math.ceil(3400 / binHz));
      let sum = 0;
      let count = 0;
      for (let i = startBin; i <= endBin; i++) {
        sum += arr[i];
        count++;
      }
      return count ? sum / (count * 255) : 0;
    }

    function encodeWav16k(floatChunks, inputRate) {
      let totalLen = 0;
      for (let i = 0; i < floatChunks.length; i++) totalLen += floatChunks[i].length;
      const mergedFull = new Float32Array(totalLen);
      let offset = 0;
      for (let i = 0; i < floatChunks.length; i++) {
        mergedFull.set(floatChunks[i], offset);
        offset += floatChunks[i].length;
      }

      // Trim leading/trailing dead silence (>160ms padding kept) to shrink upload payload by ~25-40%
      const winSize = Math.max(160, Math.floor(inputRate * 0.02));
      const padSamples = Math.floor(inputRate * 0.16);
      let firstActive = 0;
      let lastActive = totalLen;
      let foundActive = false;
      for (let pos = 0; pos < totalLen; pos += winSize) {
        const end = Math.min(totalLen, pos + winSize);
        let sq = 0;
        for (let k = pos; k < end; k++) sq += mergedFull[k] * mergedFull[k];
        const rms = Math.sqrt(sq / Math.max(1, end - pos));
        if (rms > 0.008) {
          if (!foundActive) {
            firstActive = Math.max(0, pos - padSamples);
            foundActive = true;
          }
          lastActive = Math.min(totalLen, end + padSamples);
        }
      }
      const merged = foundActive && (lastActive - firstActive) >= Math.floor(inputRate * 0.25)
        ? mergedFull.subarray(firstActive, lastActive)
        : mergedFull;
      totalLen = merged.length;

      const targetRate = 16000;
      const ratio = inputRate / targetRate;
      const outLen = Math.max(1, Math.floor(totalLen / ratio));
      const buffer = new ArrayBuffer(44 + outLen * 2);
      const view = new DataView(buffer);

      function writeStr(pos, s) {
        for (let i = 0; i < s.length; i++) view.setUint8(pos + i, s.charCodeAt(i));
      }
      writeStr(0, 'RIFF');
      view.setUint32(4, 36 + outLen * 2, true);
      writeStr(8, 'WAVE');
      writeStr(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true); // PCM
      view.setUint16(22, 1, true); // mono
      view.setUint32(24, targetRate, true);
      view.setUint32(28, targetRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, 'data');
      view.setUint32(40, outLen * 2, true);

      // Anti-aliasing box-average low-pass filter before downsampling to 16kHz
      // (prevents high-frequency sibilant aliasing like "Simon" -> "蔡孟/塞梦")
      let outPos = 44;
      for (let i = 0; i < outLen; i++) {
        const startF = i * ratio;
        const endF = Math.min(totalLen, (i + 1) * ratio);
        const startI = Math.floor(startF);
        const endI = Math.min(totalLen, Math.ceil(endF));
        let acc = 0;
        let weightSum = 0;
        for (let j = startI; j < endI; j++) {
          const w = Math.min(endF, j + 1) - Math.max(startF, j);
          if (w > 0) {
            acc += merged[j] * w;
            weightSum += w;
          }
        }
        const sample = weightSum > 0 ? acc / weightSum : merged[Math.min(totalLen - 1, startI)];
        const clamped = Math.max(-1, Math.min(1, sample));
        view.setInt16(outPos, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
        outPos += 2;
      }
      return new Blob([buffer], { type: 'audio/wav' });
    }

    async function blobToBase64(blob) {
      const buf = await blob.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    }

    async function sendAudioBlobToSTT(blob, maxLevel, keepMicLive) {
      if (!voiceModeActive) return;
      if (blob.size < 1600) {
        console.warn('[agent-voice] audio clip too small (' + blob.size + ' bytes), skipping /voice-turn');
        setState('idle');
        if (!keepMicLive) {
          setCaption(resolveRecognitionLang().startsWith('zh') ? '录音太短，请点击后说话。' : 'Recording too short — tap and speak.', true);
        }
        return;
      }

      const myTurn = turnId;
      isTranscribingSTT = true;
      setState('thinking');
      setCaption(resolveRecognitionLang().startsWith('zh') ? '正在识别语音…' : 'Transcribing…', true);
      try {
        const t0 = performance.now();
        let data = null;
        let usedVoiceTurn = false;

        // Primary fast path: combined POST /voice-turn (STT + Router in 1 RTT; Cloudflare Edge direct to Groq when configured)
        try {
          const audioB64 = await blobToBase64(blob);
          const turnPayload = {
            audio_b64: audioB64,
            mime_type: blob.type || 'audio/wav',
            language: langPref !== 'auto' ? langPref : null,
            history: typeof bridge.getHistory === 'function' ? bridge.getHistory().slice(-6) : [],
            active_bg_job: (bgJob && (bgJob.status === 'running' || bgJob.status === 'ready'))
              ? {
                  query: bgJob.query,
                  status: bgJob.status,
                  elapsed_ms: Math.round(performance.now() - bgJob.startedAt),
                }
              : null,
          };
          const vtUrl = bridge.getBackend() + '/voice-turn';
          console.log('[agent-voice] POST', vtUrl, 'wavBytes=' + blob.size, 'b64Bytes=' + audioB64.length);
          if (sttAbort) { try { sttAbort.abort(); } catch {} }
          sttAbort = new AbortController();
          const sttTimeout = setTimeout(() => { if (sttAbort) sttAbort.abort(); }, 12000);
          let resp;
          try {
            resp = await fetch(vtUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(turnPayload),
              signal: sttAbort.signal,
            });
          } finally {
            clearTimeout(sttTimeout);
          }
          if (resp.status === 404 || resp.status === 405) {
            console.log('[agent-voice] /voice-turn unavailable (' + resp.status + '), falling back to /stt');
          } else {
            if (!resp.ok) {
              const errText = await resp.text().catch(() => '');
              console.error('[agent-voice] /voice-turn failed:', resp.status, errText);
              throw new Error('voice-turn HTTP ' + resp.status);
            }
            data = await resp.json();
            usedVoiceTurn = true;
          }
        } catch (vtErr) {
          if (vtErr && String(vtErr.message || '').startsWith('voice-turn HTTP')) {
            throw vtErr;
          }
          console.warn('[agent-voice] /voice-turn error, falling back to /stt:', vtErr);
        }

        // Legacy fallback if /voice-turn wasn't available
        if (!usedVoiceTurn) {
          const langParam = langPref !== 'auto' ? '?language=' + encodeURIComponent(langPref) : '';
          const sttUrl = bridge.getBackend() + '/stt' + langParam;
          console.log('[agent-voice] POST', sttUrl, 'bytes=' + blob.size, 'type=' + blob.type);
          if (sttAbort) { try { sttAbort.abort(); } catch {} }
          sttAbort = new AbortController();
          const sttFallbackTimeout = setTimeout(() => { if (sttAbort) sttAbort.abort(); }, 12000);
          let resp;
          try {
            resp = await fetch(sttUrl, {
              method: 'POST',
              headers: { 'Content-Type': blob.type || 'audio/wav' },
              body: blob,
              signal: sttAbort.signal,
            });
          } finally {
            clearTimeout(sttFallbackTimeout);
          }
          if (!resp.ok) {
            const errText = await resp.text().catch(() => '');
            console.error('[agent-voice] /stt failed:', resp.status, errText);
            throw new Error('STT HTTP ' + resp.status);
          }
          data = await resp.json();
        }

        const dt = Math.round(performance.now() - t0);
        if (!voiceModeActive) {
          console.log('[agent-voice] STT response ignored (voice mode closed)');
          return;
        }
        if (myTurn !== turnId) {
          console.log('[agent-voice] STT response ignored (turn superseded, myTurn=' + myTurn + ' cur=' + turnId + ')');
          return;
        }
        // Reset STT flag BEFORE submitVoiceQuery() calls interruptTurn() (which increments turnId)!
        isTranscribingSTT = false;
        if (usedVoiceTurn) {
          console.log('[agent-voice] /voice-turn OK:', {
            totalMs: dt,
            sttMs: data && data.stt_ms,
            routeMs: data && data.route_ms,
            edge: !!(data && data.edge),
            provider: data && data.provider,
            text: data && data.text,
            intent: data && data.route && data.route.intent,
          });
        } else {
          console.log('[agent-voice] /stt OK:', 'ms=' + dt, data);
        }
        const text = (data && data.text ? String(data.text) : '').trim();
        const sttLang = data && typeof data.language === 'string' ? data.language : null;
        const precomputedRoute = (usedVoiceTurn && data && data.route && typeof data.route === 'object') ? data.route : null;
        if (text) {
          clearPendingGrace();
          let combinedText = text;
          let combinedLang = sttLang;
          const hadPending = !!pendingUtterance;
          if (pendingUtterance) {
            combinedText = mergeUtterances(pendingUtterance.text, text);
            combinedLang = sttLang || pendingUtterance.lang;
            console.log('[agent-voice] Merged continuation utterance:', combinedText);
            pendingUtterance = null;
          }

          // Semantic End-of-Turn: if user paused mid-sentence in Duplex mode, grant a 1.85s grace window
          if (keepMicLive && duplexActive && !hadPending && isLikelyIncompleteUtterance(combinedText)) {
            console.log('[agent-voice] Semantic EOT: likely incomplete, holding for 1.85s grace window:', combinedText);
            pendingUtterance = { text: combinedText, lang: combinedLang };
            setState('idle');
            const isZh = (combinedLang || resolveRecognitionLang()).startsWith('zh');
            setCaption(combinedText + (isZh ? ' …（继续说，我在听）' : ' … (keep going, listening)'), false);
            pendingGraceTimer = setTimeout(() => {
              pendingGraceTimer = null;
              if (!pendingUtterance || !voiceModeActive || duplexCapturing) return;
              const toSend = pendingUtterance;
              pendingUtterance = null;
              console.log('[agent-voice] Semantic EOT grace window elapsed -> submitting:', toSend.text);
              setCaption(toSend.text, false);
              submitVoiceQuery(toSend.text, toSend.lang);
            }, 1850);
            return;
          }

          // Confirmed real human speech! Discard any paused turn snapshot before handling the new utterance.
          pausedTurn = null;
          setUserCaption(combinedText);
          // Only reuse precomputedRoute when text was not merged with a prior pendingUtterance
          submitVoiceQuery(combinedText, combinedLang, hadPending ? null : precomputedRoute);
        } else {
          console.log('[agent-voice] /stt returned empty text (maxMicLevel=' + maxLevel.toFixed(4) + ')');
          const silentMic = maxLevel < 0.002;
          const trackLabel = (micStream && micStream.getAudioTracks()[0] && micStream.getAudioTracks()[0].label) || '';
          const msg = silentMic
            ? (resolveRecognitionLang().startsWith('zh')
                ? '未检测到麦克风声音（音量 0' + (trackLabel ? ' · ' + trackLabel : '') + '），请检查浏览器麦克风设备。'
                : 'No microphone signal detected (level 0). Check your browser mic device.')
            : (keepMicLive
                ? (resolveRecognitionLang().startsWith('zh') ? '全双工监听中，随时开口说话…' : 'Duplex live — just speak anytime…')
                : (resolveRecognitionLang().startsWith('zh') ? '没听清楚，点击再试一次。' : "Didn't catch that — tap to retry."));
          recoverAfterFalseAlarm(msg);
        }
      } catch (err) {
        console.error('[agent-voice] /stt exception:', err);
        if (myTurn !== turnId || !voiceModeActive) return;
        fallbackForm.classList.add('visible');
        recoverAfterFalseAlarm(
          resolveRecognitionLang().startsWith('zh')
            ? '语音识别失败，请点击重试或在下方输入。'
            : 'Voice transcription failed — tap to retry or type below.'
        );
      } finally {
        if (myTurn === turnId || !voiceModeActive) isTranscribingSTT = false;
      }
    }

    function stopDuplexSession(opts) {
      const preserveBgJob = !!(opts && opts.preserveBgJob);
      duplexActive = false;
      duplexStarting = false;
      duplexCapturing = false;
      duplexPausedForIdle = false;
      clearPendingGrace();
      pendingUtterance = null;
      activeThinkingUtterance = null;
      pausedTurn = null;
      if (!preserveBgJob) cancelBgJob();
      duplexPreBuffer = [];
      duplexSpeechFrames = [];
      duplexOnsetAt = 0;
      duplexBargeAt = 0;
      if (duplexRaf) {
        cancelAnimationFrame(duplexRaf);
        duplexRaf = 0;
      }
      if (duplexProcessor) {
        try { duplexProcessor.onaudioprocess = null; duplexProcessor.disconnect(); } catch {}
        duplexProcessor = null;
      }
      if (duplexSilentGain) {
        try { duplexSilentGain.disconnect(); } catch {}
        duplexSilentGain = null;
      }
      releaseMicStream();
    }

    function commitDuplexUtterance() {
      if (!duplexCapturing) return;
      duplexCapturing = false;
      const frames = duplexSpeechFrames.slice();
      duplexSpeechFrames = [];
      const peak = duplexMaxLevel;
      const elapsedMs = Math.round(performance.now() - duplexCaptureStartedAt);
      // Ignore ultra-short clicks (< 380ms) or quiet noise (< 0.065) that trigger Whisper hallucinations,
      // and auto-resume any paused TTS or ready bgJob instead of sitting in dead silence!
      if (elapsedMs < 380 || peak < 0.065) {
        console.log('[agent-voice] Ignoring brief noise burst:', { elapsedMs, peak: Number(peak.toFixed(4)) });
        recoverAfterFalseAlarm();
        return;
      }
      const sampleRate = (audioCtx && audioCtx.sampleRate) || 48000;
      const wavBlob = encodeWav16k(frames, sampleRate);
      console.log('[agent-voice] Duplex utterance committed:', {
        elapsedMs,
        frameCount: frames.length,
        wavBytes: wavBlob.size,
        maxLevel: Number(peak.toFixed(4)),
      });
      sendAudioBlobToSTT(wavBlob, peak, true);
    }

    async function startDuplexSession() {
      if (duplexActive || duplexStarting) return;
      duplexStarting = true;
      stopListening();
      if (!bridge.getHealth() && typeof bridge.ensureHealth === 'function') {
        await Promise.race([
          bridge.ensureHealth(),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      }
      if (!canUseBackendSTT()) {
        duplexStarting = false;
        console.warn('[agent-voice] Backend STT unavailable, falling back to browser SpeechRecognition');
        startBrowserSpeechRecognition();
        return;
      }
      try {
        await ensureMicAnalyser();
        if (!micStream || !micSource || !audioCtx) throw new Error('Mic stream unavailable');
      } catch (err) {
        duplexStarting = false;
        console.error('[agent-voice] Duplex mic init failed:', err);
        fallbackForm.classList.add('visible');
        setState('idle');
        setCaption(
          resolveRecognitionLang().startsWith('zh')
            ? '未获得麦克风权限，你仍可以在下方打字并听语音回复。'
            : 'Microphone permission denied — you can still type below.',
          true
        );
        return;
      }
      duplexStarting = false;
      if (!voiceModeActive || !duplexEnabled) {
        releaseMicStream();
        return;
      }

      const bufSize = 2048;
      const preFramesCap = Math.max(6, Math.ceil((0.5 * audioCtx.sampleRate) / bufSize));
      duplexPreBuffer = [];
      duplexSpeechFrames = [];
      duplexCapturing = false;
      duplexNoiseFloor = 0.03;
      duplexOnsetAt = 0;
      duplexBargeAt = 0;
      duplexLastLogAt = 0;

      // Capture raw mono PCM continuously with 500ms pre-speech ring buffer (zero clipped syllables on barge-in)
      duplexProcessor = audioCtx.createScriptProcessor(bufSize, 1, 1);
      duplexSilentGain = audioCtx.createGain();
      duplexSilentGain.gain.value = 0;
      duplexProcessor.onaudioprocess = (ev) => {
        if (!duplexActive) return;
        const input = ev.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        duplexPreBuffer.push(copy);
        if (duplexPreBuffer.length > preFramesCap) duplexPreBuffer.shift();
        if (duplexCapturing) {
          duplexSpeechFrames.push(copy);
        }
      };
      micSource.connect(duplexProcessor);
      duplexProcessor.connect(duplexSilentGain);
      duplexSilentGain.connect(audioCtx.destination);

      duplexActive = true;
      duplexPausedForIdle = false;
      duplexLastActivityAt = performance.now();
      setState('idle');
      setCaption(
        resolveRecognitionLang().startsWith('zh')
          ? '全双工已开启 — 随时开口说话或打断（建议戴耳机）'
          : 'Full-duplex live — speak anytime to talk or interrupt (headphones recommended)',
        true
      );
      console.log('[agent-voice] Full-Duplex session started, sampleRate=' + audioCtx.sampleRate + ', preBufferFrames=' + preFramesCap);

      function duplexLoop() {
        if (!duplexActive || !voiceModeActive) {
          duplexRaf = 0;
          return;
        }
        duplexRaf = requestAnimationFrame(duplexLoop);
        const now = performance.now();
        const voiceLevel = sampleVoiceBandLevel(micAnalyser);
        const ttsLevel = state === 'speaking' ? sampleAnalyserLevel(ttsAnalyser) : 0;

        if (state !== 'idle' || duplexCapturing) {
          duplexLastActivityAt = now;
        }
        if (sourcePopupOpen || document.hidden) {
          duplexOnsetAt = 0;
          duplexBargeAt = 0;
          return;
        }
        if (!duplexCapturing && state === 'idle' && duplexLastActivityAt && (now - duplexLastActivityAt > DUPLEX_IDLE_PAUSE_MS)) {
          console.log('[agent-voice] Duplex idle timeout reached -> pausing mic');
          stopDuplexSession({ preserveBgJob: true });
          duplexPausedForIdle = true;
          setState('idle');
          setCaption(
            resolveRecognitionLang().startsWith('zh')
              ? '空闲超时已暂停麦克风，点击流体球恢复监听。'
              : 'Mic paused after inactivity — tap the orb to resume.',
            true
          );
          return;
        }
        if (!duplexCapturing) {
          if (state === 'idle') {
            if (now < duplexCooldownUntil) {
              duplexOnsetAt = 0;
              return;
            }
            // Adapt ambient noise floor slowly when idle
            if (voiceLevel < duplexNoiseFloor * 2.2) {
              duplexNoiseFloor = Math.max(0.012, Math.min(0.08, duplexNoiseFloor * 0.97 + voiceLevel * 0.03));
            }
            const startThresh = Math.max(0.065, duplexNoiseFloor * 2.8);
            if (voiceLevel > startThresh) {
              if (!duplexOnsetAt) duplexOnsetAt = now;
              else if (now - duplexOnsetAt >= 140) {
                console.log('[agent-voice] Duplex speech onset:', {
                  voiceLevel: Number(voiceLevel.toFixed(4)),
                  noiseFloor: Number(duplexNoiseFloor.toFixed(4)),
                  startThresh: Number(startThresh.toFixed(4)),
                });
                duplexOnsetAt = 0;
                clearPendingGrace();
                duplexCapturing = true;
                duplexCaptureStartedAt = now;
                duplexLastVoiceAt = now;
                duplexMaxLevel = voiceLevel;
                duplexSpeechFrames = duplexPreBuffer.slice();
                playEarcon('onset');
                setState('listening');
                setCaption(
                  pendingUtterance
                    ? (pendingUtterance.text + ' …')
                    : (resolveRecognitionLang().startsWith('zh') ? '正在听你说…' : 'Listening…'),
                  !pendingUtterance
                );
              }
            } else {
              duplexOnsetAt = 0;
            }
          } else if (state === 'speaking' || state === 'thinking') {
            // While /stt is still transcribing a just-finished breath, don't drop it via barge-in —
            // require a clearer sustained onset (or wait a tick) so quick multi-breath speech stays intact.
            const isThinkingPhase = state === 'thinking';
            const bargeThresh = isTranscribingSTT
              ? Math.max(0.16, duplexNoiseFloor * 3.6)
              : isThinkingPhase
                ? Math.max(0.10, duplexNoiseFloor * 3.0)
                : Math.max(0.18, duplexNoiseFloor * 4.0, ttsLevel * 0.90);
            const bargeHoldMs = isTranscribingSTT ? 420 : isThinkingPhase ? 260 : 320;
            if (voiceLevel > bargeThresh) {
              if (!duplexBargeAt) duplexBargeAt = now;
              else if (now - duplexBargeAt >= bargeHoldMs) {
                console.log('[agent-voice] VOICE BARGE-IN triggered!', {
                  phase: state,
                  transcribing: isTranscribingSTT,
                  voiceLevel: Number(voiceLevel.toFixed(4)),
                  ttsLevel: Number(ttsLevel.toFixed(4)),
                  bargeThresh: Number(bargeThresh.toFixed(4)),
                });
                duplexBargeAt = 0;
                clearPendingGrace();
                // Snapshot any unplayed speaking items so false-alarm noises auto-resume cleanly!
                if (state === 'speaking') {
                  const rem = audioQueue.snapshotRemaining();
                  if (rem.length) {
                    pausedTurn = { lang: lastDetectedLang || 'zh', items: rem };
                    console.log('[agent-voice] Saved pausedTurn snapshot for false-alarm recovery:', rem.length);
                  }
                }
                const hasActiveBgJob = !!(bgJob && (bgJob.status === 'running' || bgJob.status === 'ready'));
                if (hasActiveBgJob) {
                  // Decoupled mode: NEVER abort bgJob or blindly concatenate strings!
                  // Let /voice-route semantically decide deliver_bg vs interrupt_meta vs continue_prev vs cancel_bg.
                  console.log('[agent-voice] Foreground barge-in while bgJob active (preserving bgJob #' + bgJob.id + ', status=' + bgJob.status + ')');
                }
                isTranscribingSTT = false;
                interruptTurn();
                playEarcon('interrupt');
                duplexCapturing = true;
                duplexCaptureStartedAt = now;
                duplexLastVoiceAt = now;
                duplexMaxLevel = voiceLevel;
                duplexSpeechFrames = duplexPreBuffer.slice();
                setState('listening');
                setCaption(
                  pendingUtterance
                    ? (pendingUtterance.text + ' …')
                    : (resolveRecognitionLang().startsWith('zh') ? '已打断，正在听你说…' : 'Interrupted — listening…'),
                  !pendingUtterance
                );
              }
            } else {
              duplexBargeAt = 0;
            }
          }
        } else {
          // Currently capturing user speech
          if (voiceLevel > duplexMaxLevel) duplexMaxLevel = voiceLevel;
          const stopThresh = Math.max(0.032, duplexNoiseFloor * 1.5);
          if (voiceLevel > stopThresh) {
            duplexLastVoiceAt = now;
          }
          if (now - duplexLastLogAt > 1000) {
            duplexLastLogAt = now;
            console.log('[agent-voice] duplex capturing...', {
              elapsedMs: Math.round(now - duplexCaptureStartedAt),
              voiceLevel: Number(voiceLevel.toFixed(4)),
              maxLevel: Number(duplexMaxLevel.toFixed(4)),
              frames: duplexSpeechFrames.length,
            });
          }
          // Adaptive silence timeout: snappy 750ms for short queries, 950ms for longer multi-clause thoughts
          const speechDurationMs = now - duplexCaptureStartedAt;
          const silenceTimeoutMs = speechDurationMs > 3200 ? 950 : 750;
          if (now - duplexLastVoiceAt > silenceTimeoutMs || speechDurationMs > 25000) {
            commitDuplexUtterance();
          }
        }
      }
      duplexRaf = requestAnimationFrame(duplexLoop);
    }

    function finishListening() {
      if (state !== 'listening') return;

      if (duplexActive && duplexCapturing) {
        commitDuplexUtterance();
        return;
      }

      if (mediaRecorder && mediaRecorder.state === 'recording') {
        console.log('[agent-voice] finishListening: stopping MediaRecorder, chunks=' + recordedChunks.length);
        stopRecorderVad();
        recorderCancelled = false;
        setCaption(resolveRecognitionLang().startsWith('zh') ? '正在识别语音…' : 'Transcribing…', true);
        try { mediaRecorder.stop(); } catch (err) { console.error('[agent-voice] mediaRecorder.stop() error:', err); stopListening(); setState('idle'); }
        return;
      }

      if (recognition) {
        if (isFinishingSpeech) return;
        isFinishingSpeech = true;
        if (silenceCommitTimer) {
          clearTimeout(silenceCommitTimer);
          silenceCommitTimer = null;
        }
        const captured = (finalTranscript + ' ' + interimTranscript).trim();
        if (captured) {
          stopListening();
          submitVoiceQuery(captured);
          return;
        }
        setCaption(resolveRecognitionLang().startsWith('zh') ? '正在识别刚才的话…' : 'Finalizing speech…', true);
        try {
          recognition.stop();
        } catch {
          stopListening();
          setState('idle');
          return;
        }
        // Safety timeout in case the browser never fires onend after stop()
        manualStopTimer = setTimeout(() => {
          manualStopTimer = null;
          if (!isFinishingSpeech) return;
          const flushed = (finalTranscript + ' ' + interimTranscript).trim();
          stopListening();
          if (flushed) submitVoiceQuery(flushed);
          else {
            setState('idle');
            fallbackForm.classList.add('visible');
            setCaption(
              resolveRecognitionLang().startsWith('zh')
                ? '没听到声音，可点击重试或在下方输入并听语音回复。'
                : 'No speech captured — tap to retry or type below.',
              true
            );
          }
        }, 1600);
        return;
      }

      setState('idle');
    }

    async function startBackendRecorderSTT() {
      if (isStartingRecorder) {
        console.log('[agent-voice] startBackendRecorderSTT ignored (already starting)');
        return;
      }
      isStartingRecorder = true;
      interruptTurn();
      stopListening();
      try {
        await ensureMicAnalyser();
        if (!micStream) throw new Error('Microphone stream unavailable');
      } catch (err) {
        isStartingRecorder = false;
        console.error('[agent-voice] startBackendRecorderSTT mic init failed:', err);
        fallbackForm.classList.add('visible');
        setState('idle');
        setCaption('Microphone permission denied — you can still type below.', true);
        return;
      }
      isStartingRecorder = false;
      if (!voiceModeActive) {
        console.log('[agent-voice] voiceModeActive became false during mic init, aborting');
        releaseMicStream();
        return;
      }

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
      recordedChunks = [];
      recorderCancelled = false;
      recorderHasSpeech = false;
      recorderSilenceStart = 0;
      recorderStartedAt = performance.now();
      let maxMicLevel = 0;
      let lastLogAt = 0;

      let mr;
      try {
        mr = mimeType ? new MediaRecorder(micStream, { mimeType }) : new MediaRecorder(micStream);
      } catch (err) {
        console.error('[agent-voice] MediaRecorder constructor failed:', err, 'falling back to browser SpeechRecognition');
        releaseMicStream();
        startBrowserSpeechRecognition();
        return;
      }
      mediaRecorder = mr;
      console.log('[agent-voice] MediaRecorder created, mimeType=' + (mr.mimeType || mimeType || 'default'));

      setState('listening');
      setCaption(resolveRecognitionLang().startsWith('zh') ? '正在录音，说完点击发送…' : 'Recording… tap when done.', true);

      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordedChunks.push(e.data);
      };

      mr.onerror = (e) => {
        console.error('[agent-voice] MediaRecorder error event:', e && e.error, e);
      };

      mr.onstop = async () => {
        stopRecorderVad();
        const wasCancelled = recorderCancelled;
        const chunks = recordedChunks.slice();
        recordedChunks = [];
        mediaRecorder = null;
        releaseMicStream();

        const elapsedMs = Math.round(performance.now() - recorderStartedAt);
        const blob = new Blob(chunks, { type: mr.mimeType || mimeType || 'audio/webm' });
        console.log('[agent-voice] MediaRecorder stopped:', {
          wasCancelled,
          voiceModeActive,
          elapsedMs,
          chunkCount: chunks.length,
          blobSize: blob.size,
          blobType: blob.type,
          maxMicLevel: Number(maxMicLevel.toFixed(4)),
          recorderHasSpeech,
        });

        if (wasCancelled || !voiceModeActive) return;
        sendAudioBlobToSTT(blob, maxMicLevel, false);
      };

      mr.start(200);
      console.log('[agent-voice] MediaRecorder started, state=' + mr.state);

      // Lightweight energy VAD: auto-stop after 1.5s of silence once user has spoken
      function monitorVad() {
        if (!mediaRecorder || mediaRecorder.state !== 'recording') {
          recorderVadRaf = 0;
          return;
        }
        recorderVadRaf = requestAnimationFrame(monitorVad);
        const now = performance.now();
        const level = sampleAnalyserLevel(micAnalyser);
        if (level > maxMicLevel) maxMicLevel = level;
        if (now - lastLogAt > 1000) {
          lastLogAt = now;
          console.log('[agent-voice] recording...', {
            elapsedMs: Math.round(now - recorderStartedAt),
            level: Number(level.toFixed(4)),
            maxMicLevel: Number(maxMicLevel.toFixed(4)),
            chunks: recordedChunks.length,
            hasSpeech: recorderHasSpeech,
          });
        }
        if (level > 0.065) {
          recorderHasSpeech = true;
          recorderSilenceStart = 0;
        } else if (recorderHasSpeech) {
          if (!recorderSilenceStart) recorderSilenceStart = now;
          else if (now - recorderSilenceStart > 950) {
            console.log('[agent-voice] VAD detected 0.95s silence after speech -> auto-stopping');
            finishListening();
            return;
          }
        }
        // Cap single clip at 25s
        if (now - recorderStartedAt > 25000) {
          console.log('[agent-voice] 25s recording cap reached -> auto-stopping');
          finishListening();
        }
      }
      recorderVadRaf = requestAnimationFrame(monitorVad);
    }

    function startBrowserSpeechRecognition() {
      if (!SpeechRec) {
        fallbackForm.classList.add('visible');
        fallbackInput.focus();
        setCaption('Browser speech input unavailable — type below to hear Simon reply.', true);
        return;
      }

      interruptTurn();
      stopListening();
      // IMPORTANT: Release any held getUserMedia stream so Windows/Chrome WASAPI
      // doesn't contend with SpeechRecognition's internal mic capture!
      releaseMicStream();

      interimTranscript = '';
      finalTranscript = '';
      isFinishingSpeech = false;
      speechActivityLevel = 0;
      setState('listening');
      setCaption(resolveRecognitionLang().startsWith('zh') ? '正在听你说…' : 'Listening…', true);

      const rec = new SpeechRec();
      rec.lang = resolveRecognitionLang();
      rec.interimResults = true;
      // Single-utterance mode is far more reliable across Chrome/Edge/Safari
      rec.continuous = false;
      rec.maxAlternatives = 1;
      recognition = rec;

      function scheduleAutoCommit() {
        if (silenceCommitTimer) clearTimeout(silenceCommitTimer);
        silenceCommitTimer = setTimeout(() => {
          const text = (finalTranscript + ' ' + interimTranscript).trim();
          if (text && state === 'listening') {
            stopListening();
            submitVoiceQuery(text);
          }
        }, 1250);
      }

      rec.onsoundstart = () => { if (recognition === rec) speechActivityLevel = 0.22; };
      rec.onspeechstart = () => { if (recognition === rec) speechActivityLevel = 0.42; };
      rec.onspeechend = () => { if (recognition === rec) speechActivityLevel = 0.14; };

      rec.onresult = (event) => {
        if (recognition !== rec) return;
        speechActivityLevel = 0.48;
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalTranscript += piece;
          else interim += piece;
        }
        interimTranscript = interim;
        const preview = (finalTranscript + ' ' + interimTranscript).trim();
        if (preview) {
          setCaption(preview, false);
          if (isFinishingSpeech && finalTranscript.trim()) {
            stopListening();
            submitVoiceQuery(preview);
          } else {
            scheduleAutoCommit();
          }
        }
      };

      rec.onerror = (event) => {
        if (recognition !== rec) return;
        const code = event && event.error;
        const captured = (finalTranscript + ' ' + interimTranscript).trim();
        stopListening();
        if (captured) {
          submitVoiceQuery(captured);
          return;
        }
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          fallbackForm.classList.add('visible');
          setState('idle');
          setCaption('Microphone permission denied — you can still type below.', true);
        } else if (code === 'no-speech' || code === 'network') {
          fallbackForm.classList.add('visible');
          setState('idle');
          setCaption(
            resolveRecognitionLang().startsWith('zh')
              ? (code === 'network'
                  ? '浏览器语音服务不可用，请直接在下方输入并听语音回复。'
                  : '没听到声音，点击再试一次（也可直接在下方输入）。')
              : (code === 'network'
                  ? 'Browser speech service unreachable — type below to hear Simon reply.'
                  : 'No speech detected. Tap to try again or type below.'),
            true
          );
        } else {
          fallbackForm.classList.add('visible');
          setState('idle');
          setCaption('Speech recognition error (' + code + '). You can type below.', true);
        }
      };

      rec.onend = () => {
        if (recognition !== rec) return;
        const text = (finalTranscript + ' ' + interimTranscript).trim();
        const wasManualStop = isFinishingSpeech;
        stopListening();
        if (state === 'listening') {
          if (text) {
            submitVoiceQuery(text);
          } else {
            setState('idle');
            if (wasManualStop) {
              fallbackForm.classList.add('visible');
              setCaption(
                resolveRecognitionLang().startsWith('zh')
                  ? '没听到声音，点击再试一次（也可直接在下方输入）。'
                  : 'No speech detected. Tap to try again or type below.',
                true
              );
            }
          }
        }
      };

      try {
        rec.start();
      } catch {
        stopListening();
        setState('idle');
      }
    }

    async function startListening() {
      ensureAudioContext();
      if (!bridge.getHealth() && typeof bridge.ensureHealth === 'function') {
        await Promise.race([
          bridge.ensureHealth(),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      }
      if (canUseBackendSTT()) {
        console.info('[agent-voice] STT engine: backend-whisper (MediaRecorder)');
        startBackendRecorderSTT();
      } else {
        console.info('[agent-voice] STT engine: browser-speech-recognition');
        startBrowserSpeechRecognition();
      }
    }

    // ─── Audio-Reactive Fluid Orb Visualizer ─────────────────
    let orbRaf = 0;
    let accentRgb = [215, 145, 70];
    let smoothLevel = 0;

    function readAccentRgb() {
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--accent)';
      document.documentElement.appendChild(probe);
      const m = getComputedStyle(probe).color.match(/[\d.]+/g);
      probe.remove();
      if (m && m.length >= 3) accentRgb = m.slice(0, 3).map(Number);
    }

    function sampleAnalyserLevel(analyser) {
      if (!analyser) return 0;
      const arr = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(arr);
      let sum = 0;
      for (let i = 0; i < arr.length; i++) sum += arr[i];
      return sum / (arr.length * 255);
    }

    function drawOrb(ts) {
      if (!voiceModeActive) { orbRaf = 0; return; }
      orbRaf = requestAnimationFrame(drawOrb);

      const ctx = orbCanvas.getContext('2d');
      if (!ctx) return;
      const w = orbCanvas.width;
      const h = orbCanvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const t = ts * 0.001;

      let targetLevel = 0.06;
      if (state === 'listening') {
        const micLvl = micAnalyser ? sampleAnalyserLevel(micAnalyser) * 1.9 : 0;
        speechActivityLevel = Math.max(0, speechActivityLevel * 0.96);
        targetLevel = Math.max(0.14 + 0.05 * Math.sin(t * 3.2), micLvl, speechActivityLevel);
      } else if (state === 'speaking') {
        targetLevel = Math.max(0.16, sampleAnalyserLevel(ttsAnalyser) * 2.1);
      } else if (state === 'thinking') {
        targetLevel = 0.16 + 0.08 * Math.sin(t * 4.2);
      } else {
        targetLevel = 0.06 + 0.03 * Math.sin(t * 1.6);
      }
      smoothLevel += (targetLevel - smoothLevel) * 0.16;
      if (window.__heroFluid && typeof window.__heroFluid.setVoiceActivity === 'function') {
        window.__heroFluid.setVoiceActivity(smoothLevel, state);
      }

      ctx.clearRect(0, 0, w, h);

      const rgb = state === 'listening' ? [110, 225, 170] : accentRgb;
      const baseR = 76 + smoothLevel * 44;

      // Ambient outer glow
      const glow = ctx.createRadialGradient(cx, cy, baseR * 0.25, cx, cy, baseR * 1.85);
      glow.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.32 + smoothLevel * 0.25})`);
      glow.addColorStop(0.55, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.10)`);
      glow.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 1.85, 0, Math.PI * 2);
      ctx.fill();

      // Organic multi-layer fluid rings
      for (let layer = 0; layer < 3; layer++) {
        const points = 64;
        const layerScale = 1 - layer * 0.16;
        const speed = (state === 'thinking' ? 2.6 : 1.35) * (layer % 2 === 0 ? 1 : -1.15);
        const amp = (6 + smoothLevel * 28) * (1 - layer * 0.22);

        ctx.beginPath();
        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * Math.PI * 2;
          const wave =
            Math.sin(angle * 3 + t * speed + layer * 1.7) * amp * 0.65 +
            Math.cos(angle * 5 - t * speed * 1.3 + layer) * amp * 0.35;
          const r = baseR * layerScale + wave;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();

        if (layer === 0) {
          ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.13)`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.55)`;
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (layer === 1) {
          ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.22)`;
          ctx.fill();
        } else {
          const coreGrad = ctx.createRadialGradient(cx - 12, cy - 14, 6, cx, cy, baseR * 0.72);
          coreGrad.addColorStop(0, `rgba(255,255,255,0.45)`);
          coreGrad.addColorStop(0.45, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.75)`);
          coreGrad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.2)`);
          ctx.fillStyle = coreGrad;
          ctx.fill();
        }
      }
    }

    // ─── Mode Activation / Deactivation ──────────────────────
    function enterVoiceMode(autoStart) {
      if (!bridge.isOpen()) bridge.openPanel({ skipFocus: true });
      ensureAudioContext();
      readAccentRgb();
      voiceModeActive = true;
      panel.classList.add('ac-voice-active');
      voiceToggleBtn.classList.add('ac-voice-active-btn');
      voiceToggleBtn.textContent = 'Text Mode';
      if (!hasAnySpeechInput()) fallbackForm.classList.add('visible');
      renderStarters();
      updateBgPill();
      updateReplayBtn();
      if (!orbRaf) orbRaf = requestAnimationFrame(drawOrb);
      if (duplexEnabled) {
        startDuplexSession();
        prewarmCommonAcks();
      } else if (autoStart && hasAnySpeechInput()) {
        startListening();
        prewarmCommonAcks();
      } else {
        setState('idle');
        setCaption(
          resolveRecognitionLang().startsWith('zh')
            ? '点击流体球说话，或点下方话题直接开始。'
            : 'Tap the orb to speak, or pick a starter below.',
          true
        );
      }
    }

    function exitVoiceMode(opts) {
      if (!voiceModeActive) return;
      const preserveBgJob = !!(opts && opts.preserveBgJob);
      voiceModeActive = false;
      stopDuplexSession({ preserveBgJob });
      stopListening();
      interruptTurn();
      releaseMicStream();
      panel.classList.remove('ac-voice-active');
      voiceToggleBtn.classList.remove('ac-voice-active-btn');
      voiceToggleBtn.textContent = 'Voice Mode';
      if (orbRaf) {
        cancelAnimationFrame(orbRaf);
        orbRaf = 0;
      }
      if (window.__heroFluid && typeof window.__heroFluid.setVoiceActivity === 'function') {
        window.__heroFluid.setVoiceActivity(0, null);
      }
      bridge.setStatus('Ready', '');
    }

    function handlePrimaryAction() {
      console.log('[agent-voice] handlePrimaryAction, state=' + state + ', duplexEnabled=' + duplexEnabled + ', duplexActive=' + duplexActive);
      ensureAudioContext();
      if (duplexEnabled) {
        if (!duplexActive) {
          startDuplexSession();
          return;
        }
        if (state === 'idle') {
          // Force-start capturing immediately on manual tap
          duplexCapturing = true;
          duplexCaptureStartedAt = performance.now();
          duplexLastVoiceAt = performance.now();
          duplexMaxLevel = 0;
          duplexSpeechFrames = duplexPreBuffer.slice();
          setState('listening');
          setCaption(resolveRecognitionLang().startsWith('zh') ? '正在听你说…' : 'Listening…', true);
          return;
        }
        if (state === 'listening') {
          commitDuplexUtterance();
          return;
        }
        if (state === 'thinking' || state === 'speaking') {
          console.log('[agent-voice] manual barge-in interrupt (duplex)');
          interruptTurn();
          duplexCapturing = true;
          duplexCaptureStartedAt = performance.now();
          duplexLastVoiceAt = performance.now();
          duplexMaxLevel = 0;
          duplexSpeechFrames = duplexPreBuffer.slice();
          setState('listening');
          setCaption(resolveRecognitionLang().startsWith('zh') ? '已打断，正在听你说…' : 'Interrupted — listening…', true);
          return;
        }
      }

      if (state === 'idle') {
        startListening();
      } else if (state === 'listening') {
        finishListening();
      } else if (state === 'thinking' || state === 'speaking') {
        // Barge-in!
        console.log('[agent-voice] barge-in interrupt');
        interruptTurn();
        if (hasAnySpeechInput()) startListening();
        else setState('idle');
      }
    }

    // ─── Wire Events ─────────────────────────────────────────
    voiceToggleBtn.addEventListener('click', () => {
      if (voiceModeActive) exitVoiceMode();
      else enterVoiceMode(false);
    });

    if (voiceInputBtn) {
      voiceInputBtn.addEventListener('click', () => enterVoiceMode(true));
    }

    window.addEventListener('simon-chat:open-voice', () => {
      enterVoiceMode(true);
    });

    toTextBtn.addEventListener('click', () => exitVoiceMode({ preserveBgJob: true }));

    if (bgPillCancelBtn) {
      bgPillCancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        cancelBgJob();
        if (state === 'thinking') {
          setState('idle');
          setCaption(resolveRecognitionLang().startsWith('zh') ? '已取消后台检索。' : 'Lookup cancelled.', true);
        }
      });
    }

    if (replayBtn) {
      replayBtn.addEventListener('click', () => {
        if (!lastAnswer || !lastAnswer.text) return;
        ensureAudioContext();
        stopListening();
        interruptTurn();
        const myTurn = turnId;
        const lang = lastAnswer.lang || 'auto';
        sourcesEl.innerHTML = '';
        if (lastAnswer.sources && lastAnswer.sources.length) {
          renderSources(lastAnswer.sources, lastAnswer.meta);
        }
        speakTextImmediate(lastAnswer.text, lang, myTurn, () => {
          finishFgAndMaybeDeliverBg(lang, myTurn);
        });
      });
    }

    document.addEventListener('visibilitychange', () => {
      if (!voiceModeActive) return;
      if (document.hidden) {
        if (duplexActive) {
          console.log('[agent-voice] Tab hidden -> pausing duplex mic');
          stopDuplexSession({ preserveBgJob: true });
          duplexPausedForIdle = true;
          if (state === 'listening') setState('idle');
          setCaption(
            resolveRecognitionLang().startsWith('zh')
              ? '页面切至后台已暂停麦克风，点击流体球恢复。'
              : 'Mic paused while tab was hidden — tap the orb to resume.',
            true
          );
        }
      }
    });

    window.addEventListener('simon-chat:source-popup', (e) => {
      const opened = !!(e.detail && e.detail.open);
      sourcePopupOpen = opened;
      if (opened && voiceModeActive && state === 'speaking') {
        const rem = audioQueue.snapshotRemaining();
        if (rem.length) {
          pausedTurn = { lang: lastDetectedLang || 'zh', items: rem };
        }
        interruptTurn();
        setState('idle');
      }
    });
    orbWrap.addEventListener('click', handlePrimaryAction);
    micMainBtn.addEventListener('click', handlePrimaryAction);

    orbWrap.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlePrimaryAction();
      }
    });

    langBtn.addEventListener('click', () => {
      const order = ['auto', 'zh', 'en', 'ja', 'ko', 'es', 'fr'];
      const labels = { auto: 'AUTO', zh: '中文', en: 'EN', ja: '日本語', ko: '한국어', es: 'ES', fr: 'FR' };
      langPref = order[(order.indexOf(langPref) + 1) % order.length];
      langBtn.textContent = labels[langPref] || langPref.toUpperCase();
      langBtn.classList.toggle('active', langPref !== 'auto');
    });

    handsfreeBtn.addEventListener('click', () => {
      duplexEnabled = !duplexEnabled;
      handsfreeBtn.classList.toggle('active', duplexEnabled);
      handsfreeBtn.textContent = duplexEnabled ? 'DUPLEX' : 'TAP';
      if (duplexEnabled) {
        if (voiceModeActive && !duplexActive) startDuplexSession();
      } else {
        stopDuplexSession();
        if (state === 'listening') setState('idle');
        setCaption(
          resolveRecognitionLang().startsWith('zh')
            ? '已切回点按说话模式，点击流体球开始。'
            : 'Tap-to-Speak mode — tap the orb to talk.',
          true
        );
      }
    });

    muteBtn.addEventListener('click', () => {
      isMuted = !isMuted;
      muteBtn.classList.toggle('muted', isMuted);
      if (masterGain && audioCtx) {
        masterGain.gain.setValueAtTime(isMuted ? 0 : 1, audioCtx.currentTime);
      }
      if (isMuted && window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
    });

    fallbackForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = fallbackInput.value.trim();
      if (!q) return;
      fallbackInput.value = '';
      submitVoiceQuery(q);
    });

    document.addEventListener('keydown', (e) => {
      if (!voiceModeActive || !bridge.isOpen()) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        handlePrimaryAction();
      }
    });

    window.addEventListener('simon-chat:state', (e) => {
      if (e.detail && e.detail.open === false && voiceModeActive) {
        exitVoiceMode();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initVoiceModule);
  } else {
    initVoiceModule();
  }
})();

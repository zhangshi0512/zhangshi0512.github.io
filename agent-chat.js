/**
 * agent-chat.js — C+E entry (fluid zone + drawer) + SSE streaming panel
 * for shizhang-agent backend.
 *
 * Backend URL is read from the global AGENT_CHAT_BACKEND or defaults below.
 *   <script>window.AGENT_CHAT_BACKEND = 'https://xxx.workers.dev';</script>
 *   <script src="agent-chat.js"></script>
 */

(function () {
  'use strict';

  // ─── Config ───────────────────────────────────────────────
  const WIDGET_VERSION = '0.5.0';
  const _isLocalDev = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const _localBackend = _isLocalDev ? new URLSearchParams(location.search).get('backend') : null;
  const BACKEND = _localBackend || window.AGENT_CHAT_BACKEND ||
    'https://simonsterrific-shizhang-agent.hf.space';
  const MAX_HISTORY = 20;
  // Small animation batches prevent visual playback from lagging far behind SSE.
  const STREAM_FLUSH_MS = 32;
  const STREAM_CHARS_PER_TICK = 96;
  const STREAM_RENDER_MS = 50;
  let history = [];

  // ─── Inject Styles ────────────────────────────────────────
  const STYLE = /*css*/`
    .ac-scrim{position:fixed;inset:0;z-index:8500;background:oklch(4% 0.012 240/0.46);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);opacity:0;pointer-events:none;transition:opacity .42s cubic-bezier(.16,1,.3,1)}
    .ac-scrim.ac-open{opacity:1;pointer-events:all}

    .ac-fluid-hit{position:absolute;inset:0;z-index:2;background:transparent;border:none;padding:0;cursor:none}
    body.fluid-zone .hero-fluid{z-index:1}
    .ac-fluid-tap-hint{position:absolute;right:10%;top:42%;z-index:3;font-family:var(--font-display,'Bebas Neue',sans-serif);font-size:11px;letter-spacing:.2em;color:var(--accent,oklch(72% 0.20 240));opacity:.65;pointer-events:none;animation:ac-hint-pulse 2.5s ease-in-out infinite}
    .ac-fluid-tap-hint.ac-hidden{display:none}
    @keyframes ac-hint-pulse{0%,100%{opacity:.4}50%{opacity:.85}}

    .ac-strip{position:fixed;right:0;top:0;bottom:0;z-index:7000;width:3px;background:var(--accent,oklch(72% 0.20 240));border:none;padding:0;opacity:.35;cursor:pointer;transition:width .3s cubic-bezier(.16,1,.3,1),opacity .3s;box-shadow:0 0 20px var(--accent-dim,oklch(72% 0.20 240/0.12))}
    .ac-strip:hover,.ac-strip:focus-visible{width:5px;opacity:.85;outline:none}
    body.ac-drawer-open .ac-strip{opacity:0;pointer-events:none}

    /* Hero Dual-Entry Glass Pill (Voice-first + Chat) */
    .ac-hero-dock{position:relative;z-index:6;pointer-events:auto;display:inline-flex;align-items:center;padding:4px;border-radius:999px;background:oklch(12% 0.01 55/0.72);-webkit-backdrop-filter:blur(20px) saturate(160%);backdrop-filter:blur(20px) saturate(160%);border:1px solid oklch(100% 0 0/0.12);box-shadow:0 10px 32px oklch(0% 0 0/0.38),0 0 28px var(--accent-dim,oklch(72% 0.20 240/0.14));transition:opacity .35s ease,transform .35s cubic-bezier(.16,1,.3,1),border-color .25s}
    .ac-hero-dock:hover{border-color:oklch(72% 0.20 240/0.45)}
    body.ac-drawer-open .ac-hero-dock{opacity:0;pointer-events:none;transform:translateY(6px)}
    .ac-dock-voice,.ac-dock-chat{background:none;border:none;display:inline-flex;align-items:center;gap:8px;cursor:pointer;border-radius:999px;transition:background .2s,color .2s;white-space:nowrap}
    .ac-dock-voice{padding:8px 16px 8px 14px;color:var(--accent,oklch(72% 0.20 240));font-family:var(--font-display,'Bebas Neue',sans-serif);font-size:14px;letter-spacing:.16em;line-height:1;background:oklch(72% 0.20 240/0.1)}
    .ac-dock-voice:hover{background:oklch(72% 0.20 240/0.2)}
    .ac-dock-sep{width:1px;height:16px;background:oklch(100% 0 0/0.12);margin:0 2px;flex:0 0 auto}
    .ac-dock-chat{padding:8px 14px;color:var(--fg-dim,oklch(65% 0.006 80));font-family:var(--font-body,'DM Mono',monospace);font-size:10px;letter-spacing:.14em;text-transform:uppercase;line-height:1}
    .ac-dock-chat:hover{color:var(--fg,oklch(95% 0.008 80));background:oklch(100% 0 0/0.05)}
    .ac-wave-bars{display:inline-flex;align-items:center;gap:2.5px;height:12px}
    .ac-wave-bars i{display:block;width:2px;height:5px;border-radius:2px;background:var(--accent,oklch(72% 0.20 240));animation:ac-wave-bar 1.35s ease-in-out infinite}
    .ac-wave-bars i:nth-child(2){height:11px;animation-delay:.2s}
    .ac-wave-bars i:nth-child(3){height:7px;animation-delay:.4s}
    @keyframes ac-wave-bar{0%,100%{transform:scaleY(.45);opacity:.65}50%{transform:scaleY(1.15);opacity:1}}

    /* Right-Edge Scroll Ear-Tab (appears after scrolling past Hero) */
    .ac-edge-dock{position:fixed;right:0;top:50%;transform:translate(100%,-50%);z-index:7100;display:inline-flex;align-items:center;gap:2px;padding:6px 6px 6px 10px;border-radius:999px 0 0 999px;background:oklch(12% 0.01 55/0.82);-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%);border:1px solid oklch(100% 0 0/0.12);border-right:none;box-shadow:-6px 0 24px oklch(0% 0 0/0.35),0 0 20px var(--accent-dim,oklch(72% 0.20 240/0.12));opacity:0;pointer-events:none;transition:transform .38s cubic-bezier(.16,1,.3,1),opacity .3s ease,border-color .25s}
    body.ac-past-hero:not(.ac-drawer-open) .ac-edge-dock{opacity:1;pointer-events:auto;transform:translate(0,-50%)}
    .ac-edge-dock:hover{border-color:oklch(72% 0.20 240/0.45)}
    .ac-edge-actions{display:inline-flex;align-items:center;gap:2px;max-width:0;overflow:hidden;opacity:0;transition:max-width .32s cubic-bezier(.16,1,.3,1),opacity .22s ease,margin .25s ease}
    .ac-edge-dock:hover .ac-edge-actions,.ac-edge-dock:focus-within .ac-edge-actions{max-width:190px;opacity:1;margin-left:6px}
    .ac-edge-trigger{background:none;border:none;padding:4px 4px 4px 2px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
    .ac-edge-btn{background:none;border:none;padding:5px 10px;border-radius:999px;cursor:pointer;font-family:var(--font-body,'DM Mono',monospace);font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--fg-dim,oklch(70% 0.006 80));transition:background .2s,color .2s;white-space:nowrap}
    .ac-edge-btn.ac-edge-voice{color:var(--accent,oklch(72% 0.20 240));font-family:var(--font-display,'Bebas Neue',sans-serif);font-size:13px;letter-spacing:.15em;background:oklch(72% 0.20 240/0.12)}
    .ac-edge-btn.ac-edge-voice:hover{background:oklch(72% 0.20 240/0.22)}
    .ac-edge-btn:hover{color:var(--fg,oklch(95% 0.008 80));background:oklch(100% 0 0/0.06)}

    .ac-mobile-strip{display:none;position:fixed;left:0;right:0;bottom:0;z-index:7000;min-height:46px;padding:6px 12px calc(6px + env(safe-area-inset-bottom));background:oklch(12% 0.01 55/0.94);border-top:1px solid oklch(72% 0.20 240/0.45);backdrop-filter:blur(14px);align-items:center;justify-content:center;gap:8px}
    .ac-mobile-btn{flex:1 1 0;height:34px;border-radius:999px;border:1px solid oklch(100% 0 0/0.1);background:transparent;color:var(--fg-dim,oklch(72% 0.006 80));font-family:var(--font-body,'DM Mono',monospace);font-size:10px;letter-spacing:.14em;text-transform:uppercase;display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer}
    .ac-mobile-btn.ac-mobile-voice{border-color:oklch(72% 0.20 240/0.4);background:oklch(72% 0.20 240/0.12);color:var(--accent,oklch(72% 0.20 240));font-family:var(--font-display,'Bebas Neue',sans-serif);font-size:14px;letter-spacing:.16em}
    body.ac-drawer-open .ac-mobile-strip{opacity:0;pointer-events:none}

    /* Hide overlapping constellation fallback label once the Hero Dual-Entry Glass Pill is mounted */
    body.ac-dock-mounted .constellation-fallback{opacity:0;pointer-events:none}

    /* Near-Fullscreen Apple-style Translucent Frosted Glass Floating Modal */
    .ac-drawer{position:fixed;top:50%;left:50%;z-index:9000;width:min(1140px,calc(100vw - 44px));height:min(840px,calc(100dvh - 48px));border-radius:28px;display:flex;flex-direction:column;overflow:hidden;border:1px solid oklch(100% 0 0/0.16);box-shadow:0 36px 96px oklch(0% 0 0/0.58),0 0 90px var(--accent-dim,oklch(72% 0.20 240/0.14));opacity:0;pointer-events:none;transform:translate(-50%,-48%) scale(.96);transition:transform .48s cubic-bezier(.16,1,.3,1),opacity .32s ease;-webkit-font-smoothing:antialiased;isolation:isolate}
    .ac-drawer.ac-open{opacity:1;pointer-events:auto;transform:translate(-50%,-50%) scale(1)}
    .ac-drawer-glass{position:absolute;inset:0;z-index:0;pointer-events:none;border-radius:inherit;background:linear-gradient(155deg,oklch(16% 0.018 240/0.58),oklch(10% 0.012 240/0.72));-webkit-backdrop-filter:blur(48px) saturate(195%) brightness(1.08);backdrop-filter:blur(48px) saturate(195%) brightness(1.08);box-shadow:inset 0 1px 0 oklch(100% 0 0/0.22),inset 0 -1px 0 oklch(100% 0 0/0.05)}
    @supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.ac-drawer-glass{background:oklch(12% 0.01 55/0.94)}}
    .ac-drawer>.ac-header,.ac-drawer>.ac-debug,.ac-drawer>.ac-body,.ac-drawer>.ac-disclaimer,.ac-drawer>.ac-input-wrap{position:relative;z-index:1;background:transparent}

    .ac-header{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;padding:18px 28px;border-bottom:1px solid oklch(100% 0 0/0.08);user-select:none}
    .ac-header-title{font-family:var(--font-display,'Bebas Neue',sans-serif);font-size:22px;letter-spacing:.06em;color:var(--fg,oklch(95% 0.008 80));display:flex;align-items:center;gap:10px}
    .ac-header-dot{width:8px;height:8px;border-radius:50%;background:var(--accent,oklch(72% 0.20 240));box-shadow:0 0 12px var(--accent,oklch(72% 0.20 240));transition:background .3s}
    .ac-header-dot.thinking{animation:ac-pulse-dot .8s ease-in-out infinite}
    @keyframes ac-pulse-dot{0%,100%{opacity:1}50%{opacity:.3}}
    .ac-header-actions{display:flex;gap:8px;align-items:center;cursor:default}
    .ac-btn{background:oklch(100% 0 0/0.04);border:1px solid oklch(100% 0 0/0.12);color:var(--fg-dim,oklch(68% 0.006 80));font-family:var(--font-body,'DM Mono',monospace);font-size:10px;letter-spacing:.1em;text-transform:uppercase;padding:6px 13px;border-radius:999px;cursor:pointer;transition:border-color .2s,color .2s,background .2s}
    .ac-btn:hover{border-color:var(--accent,oklch(72% 0.20 240));color:var(--fg,oklch(95% 0.008 80));background:oklch(100% 0 0/0.08)}
    .ac-status{font-size:9px;letter-spacing:.08em;text-transform:uppercase;color:var(--fg-dim,oklch(55% 0.006 80));margin-right:4px}
    .ac-status.active{color:var(--accent,oklch(72% 0.20 240))}
    .ac-status.error{color:oklch(72% 0.20 30)}
    .ac-debug{padding:0 28px;border-top:1px solid oklch(25% 0.008 55/0);display:grid;gap:0;max-height:0;overflow:hidden;opacity:0;transition:padding .25s ease,gap .25s ease,max-height .25s ease,opacity .2s ease,border-color .2s ease}
   .ac-debug.ac-debug-active{padding:12px 28px 0;gap:8px;max-height:320px;opacity:1;border-top-color:oklch(100% 0 0/0.06)}
    .ac-debug-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .ac-debug-label{font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:var(--fg-dim,oklch(55% 0.006 80))}
    .ac-debug-chip{font-size:10px;line-height:1.35;padding:4px 8px;border-radius:999px;border:1px solid oklch(30% 0.008 55);background:oklch(100% 0 0/0.03);color:var(--fg,oklch(95% 0.008 80))}
    .ac-debug-chip.dim{color:var(--fg-dim,oklch(55% 0.006 80))}
    .ac-debug-note{font-size:9px;line-height:1.45;color:var(--fg-dim,oklch(55% 0.006 80))}

    .ac-body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;width:100%;max-width:820px;margin:0 auto;padding:24px 28px;display:flex;flex-direction:column;gap:14px;scroll-behavior:smooth;scrollbar-width:none;-ms-overflow-style:none}
    .ac-body::-webkit-scrollbar{display:none}

    /* Messages — solid 100% opaque bubbles over frosted panel */
    .ac-msg{flex:0 0 auto;max-width:88%;font-size:12px;line-height:1.7;font-family:var(--font-body,'DM Mono',monospace);padding:10px 14px;border-radius:8px;animation:ac-fade-in .3s ease;word-break:break-word;scrollbar-width:none;-ms-overflow-style:none;opacity:1;isolation:isolate}
    .ac-msg::-webkit-scrollbar{display:none}
    .ac-msg-user{align-self:flex-end;background:var(--accent,oklch(72% 0.20 240));color:oklch(10% 0.012 55);font-weight:500;border-bottom-right-radius:2px}
    .ac-msg-agent{align-self:flex-start;background:oklch(18% 0.01 55);color:var(--fg,oklch(95% 0.008 80));border-bottom-left-radius:2px;border:1px solid oklch(25% 0.008 55);overflow:auto;max-width:min(88%,100%);max-height:min(65vh,520px);box-shadow:0 2px 8px oklch(0% 0 0/0.18)}
    .ac-msg-agent.ac-msg-streaming{border-left:2px solid var(--accent,oklch(72% 0.20 240))}
    .ac-msg-agent::-webkit-scrollbar{display:none}

    /* Markdown inside agent messages */
    .ac-md h1,.ac-md h2,.ac-md h3,.ac-md h4,.ac-md h5,.ac-md h6{font-family:var(--font-display,'Bebas Neue',sans-serif);font-weight:400;margin:8px 0 4px;line-height:1.3;color:var(--fg,oklch(95% 0.008 80))}
    .ac-md h1{font-size:17px;letter-spacing:.04em}
    .ac-md h2{font-size:15px;letter-spacing:.03em}
    .ac-md h3{font-size:13px;letter-spacing:.02em}
    .ac-md h4{font-size:12px;letter-spacing:.02em}
    .ac-md h5,.ac-md h6{font-size:11px;letter-spacing:.01em;color:var(--fg-dim,oklch(80% 0.006 80))}
    .ac-md strong{color:var(--accent,oklch(72% 0.20 240));font-weight:600}
    .ac-md em{color:oklch(85% 0.008 80);font-style:italic}
    .ac-md del{color:oklch(55% 0.006 80);text-decoration:line-through}
    .ac-md img{max-width:100%;height:auto;border-radius:6px;margin:6px 0;display:block}
    .ac-md li.ac-task-item{list-style:none;margin-left:-1.1em}
    .ac-md .ac-task{color:oklch(55% 0.006 80);margin-right:2px}
    .ac-md .ac-task-done{color:var(--accent,oklch(72% 0.20 240))}
    .ac-md code{background:oklch(22% 0.01 55);color:var(--accent,oklch(72% 0.20 240));padding:1px 5px;border-radius:3px;font-family:var(--font-body,'DM Mono',monospace);font-size:11px}
    .ac-md pre{background:oklch(14% 0.01 55);border:1px solid oklch(22% 0.008 55);border-radius:6px;padding:10px 14px;overflow:auto;font-size:11px;line-height:1.6;margin:8px 0;scrollbar-width:none;-ms-overflow-style:none}
    .ac-md pre::-webkit-scrollbar{display:none}
    .ac-md pre code{background:none;color:var(--fg,oklch(95% 0.008 80));padding:0;font-size:inherit}
    .ac-md ul,.ac-md ol{margin:6px 0;padding:0 6px 0 1.35em;list-style-position:inside}
    .ac-md li{margin:3px 0;padding-left:2px;line-height:1.6}
    .ac-md li::marker{color:var(--accent,oklch(72% 0.20 240))}
    .ac-md a{color:var(--accent,oklch(72% 0.20 240));text-decoration:underline;text-underline-offset:2px}
    .ac-md a:hover{opacity:.8}
    .ac-md blockquote{border-left:3px solid var(--accent,oklch(72% 0.20 240));padding:4px 0 4px 12px;margin:6px 0;color:oklch(60% 0.006 80);font-style:italic}
    .ac-md table{width:max-content;min-width:100%;border-collapse:collapse;margin:8px 0;font-size:11px;line-height:1.5}
    .ac-md th,.ac-md td{border:1px solid oklch(25% 0.008 55);padding:6px 10px;text-align:left;vertical-align:top}
    .ac-md th{background:oklch(18% 0.01 55);color:var(--accent,oklch(72% 0.20 240));font-weight:600;white-space:nowrap}
    .ac-md td{color:var(--fg-dim,oklch(80% 0.006 80))}
    .ac-md tr:nth-child(even) td{background:oklch(15% 0.008 55)}
    .ac-md hr{border:none;border-top:1px solid oklch(25% 0.008 55);margin:10px 0}
    .ac-md p{margin:0 0 6px}
    .ac-md p:last-child{margin-bottom:0}
    .ac-truncation-notice{margin-top:10px;padding-top:8px;border-top:1px solid oklch(72% 0.20 30/0.45);color:oklch(72% 0.12 30);font-size:10px;line-height:1.5}

    /* Thought */
    .ac-thought{flex:0 0 auto;align-self:flex-start;max-width:92%;font-size:10px;line-height:1.6;font-style:italic;font-family:var(--font-body,'DM Mono',monospace);color:oklch(50% 0.006 80);padding:6px 12px;border-radius:6px;background:oklch(14% 0.005 55);border-left:2px solid oklch(30% 0.008 55);animation:ac-fade-in .25s ease}
    .ac-transient{flex:0 0 auto;align-self:flex-start;max-width:94%;width:100%;padding:9px 12px 8px;border-radius:8px;background:oklch(14% 0.005 55);border:1px solid oklch(22% 0.008 55);animation:ac-fade-in .25s ease;overflow:hidden}
    .ac-transient-list{position:relative;display:flex;flex-direction:column;gap:5px;padding-left:13px;border-left:1px solid oklch(32% 0.02 240/0.5)}
    .ac-transient-item{position:relative;font-family:var(--font-body,'DM Mono',monospace);font-size:10px;line-height:1.45;color:oklch(62% 0.006 80);animation:ac-timeline-in .32s cubic-bezier(.16,1,.3,1);transition:opacity .25s,transform .25s}
    .ac-transient-item::before{content:'';position:absolute;left:-16px;top:.55em;width:6px;height:6px;border-radius:50%;background:oklch(38% 0.012 80);box-shadow:0 0 0 3px oklch(14% 0.005 55)}
    .ac-transient-item.current{color:oklch(78% 0.008 80)}
    .ac-transient-item.current::before{background:var(--accent,oklch(72% 0.20 240));box-shadow:0 0 10px oklch(72% 0.20 240/0.45),0 0 0 3px oklch(14% 0.005 55);animation:ac-pulse-dot .9s ease-in-out infinite}
    .ac-transient-item.old-1{opacity:.7}
    .ac-transient-item.old-2{opacity:.5}
    .ac-transient-item.old-3{opacity:.34}
    .ac-transient-item.old-4{opacity:.22}
    .ac-transient-item.temporal{color:oklch(72% 0.16 240)}
    .ac-transient-item.temporal.current{color:oklch(78% 0.14 240)}
    @keyframes ac-timeline-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}

    /* Tool Card */
    .ac-tool-card{flex:0 0 auto;align-self:flex-start;max-width:94%;width:100%;background:oklch(16% 0.01 55);border:1px solid oklch(22% 0.008 55);border-radius:8px;overflow:hidden;animation:ac-fade-in .25s ease;transition:border-color .2s}
    .ac-tool-card:hover{border-color:oklch(35% 0.01 55)}
    .ac-tool-card-header{display:flex;align-items:center;gap:8px;padding:8px 12px;cursor:pointer;user-select:none;transition:background .15s}
    .ac-tool-card-header:hover{background:oklch(19% 0.008 55)}
    .ac-tool-card-header .ac-tool-icon{width:24px;height:24px;border-radius:5px;background:oklch(22% 0.01 55);display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0}
    .ac-tool-card-header .ac-tool-label{flex:1 1 auto;min-width:0;font-family:var(--font-body,'DM Mono',monospace);font-size:10px;letter-spacing:.04em;color:var(--fg,oklch(95% 0.008 80));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ac-tool-card-header .ac-tool-chevron{font-size:8px;color:oklch(45% 0.006 80);transition:transform .2s;flex-shrink:0}
    .ac-tool-card.expanded .ac-tool-chevron{transform:rotate(180deg)}
    .ac-tool-card-body{display:none;padding:8px 12px 12px;border-top:1px solid oklch(22% 0.008 55);font-family:var(--font-body,'DM Mono',monospace);font-size:10px;line-height:1.6;color:oklch(60% 0.006 80);max-height:180px;overflow-y:auto;scrollbar-width:none;-ms-overflow-style:none}
    .ac-tool-card-body::-webkit-scrollbar{display:none}
    .ac-tool-card.expanded .ac-tool-card-body{display:block}
    .ac-tool-card-body .ac-match-count{display:inline-flex;align-items:center;gap:4px;background:oklch(22% 0.01 55);color:var(--accent,oklch(72% 0.20 240));padding:2px 8px;border-radius:10px;font-size:10px;font-weight:500;margin-bottom:6px}
    .ac-tool-card-body .ac-result-line{padding:3px 0;border-bottom:1px solid oklch(17% 0.005 55)}
    .ac-tool-card-body .ac-result-line:last-child{border-bottom:none}
    .ac-tool-card-body .ac-truncated{color:oklch(45% 0.006 80);margin-top:4px;font-style:italic}

    /* Sources */
    .ac-sources-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px;margin-top:10px;padding-top:8px;border-top:1px solid oklch(22% 0.008 55)}
    .ac-sources-label{margin-right:auto;font-family:var(--font-body,'DM Mono',monospace);font-size:9px;letter-spacing:.06em;text-transform:uppercase;color:oklch(45% 0.006 80)}
    .ac-sources-note{margin-top:6px;font-family:var(--font-body,'DM Mono',monospace);font-size:9px;line-height:1.5;color:oklch(45% 0.006 80);font-style:italic;text-align:right}
    .ac-source-chip{width:22px;height:22px;border-radius:6px;background:oklch(22% 0.01 55);border:1px solid oklch(30% 0.01 55);color:var(--accent,oklch(72% 0.20 240));font-family:var(--font-body,'DM Mono',monospace);font-size:11px;line-height:1;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;transition:background .15s,border-color .15s,transform .1s}
    .ac-source-chip:hover{background:oklch(26% 0.012 55);border-color:var(--accent,oklch(72% 0.20 240))}
    .ac-source-chip:active{transform:scale(.92)}
    .ac-source-popup{position:absolute;inset:0;z-index:10;display:flex;align-items:center;justify-content:center;padding:20px;background:oklch(8% 0.01 55/0.55);animation:ac-fade-in .18s ease}
    .ac-source-popup-card{display:flex;flex-direction:column;width:100%;max-width:100%;max-height:80%;background:oklch(15% 0.01 55);border:1px solid oklch(30% 0.01 55);border-radius:10px;box-shadow:0 18px 50px oklch(0% 0 0/0.5);overflow:hidden}
    .ac-source-popup-header{display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border-bottom:1px solid oklch(22% 0.008 55)}
    .ac-source-popup-title{flex:1 1 auto;min-width:0;font-family:var(--font-body,'DM Mono',monospace);font-size:12px;line-height:1.4;color:var(--fg,oklch(95% 0.008 80));word-break:break-word}
    .ac-source-popup-close{flex:0 0 auto;background:none;border:none;color:oklch(55% 0.006 80);font-size:16px;line-height:1;cursor:pointer;padding:2px 4px;transition:color .15s}
    .ac-source-popup-close:hover{color:var(--fg,oklch(95% 0.008 80))}
    .ac-source-popup-body{padding:12px 14px;overflow-y:auto;font-family:var(--font-body,'DM Mono',monospace);font-size:11px;line-height:1.7;color:oklch(72% 0.006 80);word-break:break-word;scrollbar-width:none;-ms-overflow-style:none}
    .ac-source-popup-body::-webkit-scrollbar{display:none}
    .ac-source-popup-note{margin-top:10px;color:oklch(45% 0.006 80);font-style:italic;font-size:10px}
    .ac-source-chip-input{color:oklch(75% 0.15 150)}
    .ac-source-chip-input:hover{border-color:oklch(75% 0.15 150)}
    .ac-source-chip-web{color:oklch(72% 0.15 300)}
    .ac-source-chip-web:hover{border-color:oklch(72% 0.15 300)}
    .ac-source-popup-titlewrap{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:5px}
    .ac-source-badge{align-self:flex-start;font-family:var(--font-body,'DM Mono',monospace);font-size:8px;letter-spacing:.05em;text-transform:uppercase;padding:2px 6px;border-radius:4px;background:oklch(28% 0.03 240/0.4);color:var(--accent,oklch(72% 0.20 240))}
    .ac-source-badge-input{background:oklch(28% 0.03 150/0.4);color:oklch(75% 0.15 150)}
    .ac-source-badge-web{background:oklch(28% 0.03 300/0.4);color:oklch(72% 0.15 300)}
    .ac-source-popup-meta{font-family:var(--font-body,'DM Mono',monospace);font-size:9px;color:oklch(55% 0.006 80)}
    .ac-source-popup-link{display:block;padding:10px 14px;border-top:1px solid oklch(22% 0.008 55);font-family:var(--font-body,'DM Mono',monospace);font-size:10px;color:var(--accent,oklch(72% 0.20 240));text-decoration:none;flex:0 0 auto}
    .ac-source-popup-link:hover{text-decoration:underline}

    /* Typing */
    .ac-typing{flex:0 0 auto;align-self:flex-start;display:flex;gap:4px;padding:8px 14px;background:oklch(18% 0.01 55);border-radius:8px;border:1px solid oklch(25% 0.008 55)}
    .ac-typing span{width:6px;height:6px;border-radius:50%;background:var(--fg-dim,oklch(55% 0.006 80));animation:ac-blink 1.4s infinite both}
    .ac-typing span:nth-child(2){animation-delay:.2s}
    .ac-typing span:nth-child(3){animation-delay:.4s}
    @keyframes ac-blink{0%,80%,100%{opacity:.3;transform:scale(.8)}40%{opacity:1;transform:scale(1)}}
    @keyframes ac-fade-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}

    /* Input */
    .ac-disclaimer{flex:0 0 auto;width:100%;max-width:820px;margin:0 auto;padding:8px 28px 0;font-family:var(--font-body,'DM Mono',monospace);font-size:9px;line-height:1.45;color:oklch(52% 0.006 80);text-align:center;border-top:1px solid oklch(100% 0 0/0.07)}
    .ac-support-link{color:oklch(68% 0.008 80);text-decoration:none;border-bottom:1px solid oklch(100% 0 0/0.22);transition:color .2s,border-color .2s;white-space:nowrap}
    .ac-support-link:hover{color:var(--accent,oklch(72% 0.20 240));border-bottom-color:var(--accent,oklch(72% 0.20 240))}
    .ac-input-wrap{flex:0 0 auto;width:100%;max-width:820px;margin:0 auto;display:flex;align-items:flex-end;gap:10px;padding:14px 28px 20px}
    .ac-input{flex:1 1 auto;background:oklch(14% 0.012 240/0.72);border:1px solid oklch(100% 0 0/0.12);border-radius:14px;padding:12px 16px;font-family:var(--font-body,'DM Mono',monospace);font-size:13px;color:var(--fg,oklch(95% 0.008 80));outline:none;resize:none;line-height:1.5;max-height:132px;overflow-y:auto;transition:border-color .2s;scrollbar-width:thin;scrollbar-color:oklch(72% 0.20 240 / 0.32) transparent}
    .ac-input:focus{border-color:var(--accent,oklch(72% 0.20 240))}
    .ac-input::placeholder{color:oklch(40% 0.006 80)}
    .ac-input::-webkit-scrollbar{width:5px}
    .ac-input::-webkit-scrollbar-track{background:transparent;margin:6px 0}
    .ac-input::-webkit-scrollbar-thumb{background:oklch(72% 0.20 240 / 0.28);border-radius:99px}
    .ac-input::-webkit-scrollbar-thumb:hover{background:oklch(72% 0.20 240 / 0.5)}
    .ac-input::-webkit-scrollbar-button{display:none;width:0;height:0}
    .ac-send{background:var(--accent,oklch(72% 0.20 240));color:oklch(10% 0.012 55);border:none;border-radius:6px;width:36px;height:36px;display:flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 auto;transition:opacity .2s}
    .ac-send:hover{opacity:.8}
    .ac-send:disabled{opacity:.35;pointer-events:none}
    .ac-send svg{width:16px;height:16px}
    .ac-voice-btn{background:oklch(16% 0.01 55);color:var(--accent,oklch(72% 0.20 240));border:1px solid oklch(30% 0.008 55);border-radius:6px;width:36px;height:36px;display:flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 auto;transition:border-color .2s,background .2s,color .2s}
    .ac-voice-btn:hover{border-color:var(--accent,oklch(72% 0.20 240));background:oklch(20% 0.015 55)}
    .ac-voice-btn svg{width:16px;height:16px}
    .ac-btn.ac-voice-active-btn{border-color:var(--accent,oklch(72% 0.20 240));color:var(--accent,oklch(72% 0.20 240));background:oklch(72% 0.20 240 / 0.12)}

    .ac-click-ripple{position:fixed;width:8px;height:8px;border-radius:50%;border:2px solid var(--accent,oklch(72% 0.20 240));pointer-events:none;z-index:8999;transform:translate(-50%,-50%);animation:ac-ripple .6s cubic-bezier(.16,1,.3,1) forwards}
    @keyframes ac-ripple{to{width:120px;height:120px;opacity:0;border-width:1px}}

    @media(hover:none),(pointer:coarse){
      .ac-fluid-hit{cursor:pointer}
      .ac-mobile-strip{display:flex}
      .ac-strip,.ac-edge-dock{display:none}
    }
    @media(max-width:768px){
      .ac-hero-dock{margin-top:16px;align-self:flex-start}
    }
    @media(max-width:640px){
      .ac-drawer{width:calc(100vw - 16px);height:calc(100dvh - 16px);border-radius:22px}
      .ac-header{padding:14px 16px;touch-action:pan-y}
      .ac-body{padding:14px 16px;gap:10px;-webkit-overflow-scrolling:touch}
      .ac-msg{max-width:92%;font-size:12px}
      .ac-msg-agent{max-height:min(52dvh,420px)}
      .ac-input-wrap{padding:10px 16px max(12px,env(safe-area-inset-bottom))}
      .ac-disclaimer{padding:6px 16px 0;font-size:8px}
      .ac-header-title{font-size:18px}
      .ac-btn{padding:6px 10px}
    }
  `;

  const styleEl = document.createElement('style');
  styleEl.textContent = STYLE;
  document.head.appendChild(styleEl);

  // ─── Build DOM ────────────────────────────────────────────
  const scrim = document.createElement('div');
  scrim.className = 'ac-scrim';
  scrim.setAttribute('aria-hidden', 'true');

  const stripBtn = document.createElement('button');
  stripBtn.className = 'ac-strip';
  stripBtn.setAttribute('aria-label', "Ask Simon — open chat");

  const edgeDock = document.createElement('div');
  edgeDock.className = 'ac-edge-dock';
  edgeDock.setAttribute('role', 'group');
  edgeDock.setAttribute('aria-label', "Talk or chat with Simon's digital twin");
  edgeDock.innerHTML = `<button class="ac-edge-trigger" type="button" aria-label="Talk live with Simon's digital twin"><span class="ac-wave-bars" aria-hidden="true"><i></i><i></i><i></i></span></button><div class="ac-edge-actions"><button class="ac-edge-btn ac-edge-voice" type="button">Talk Live</button><button class="ac-edge-btn ac-edge-chat" type="button">Chat</button></div>`;

  const mobileStrip = document.createElement('div');
  mobileStrip.className = 'ac-mobile-strip';
  mobileStrip.setAttribute('role', 'group');
  mobileStrip.setAttribute('aria-label', "Ask Simon's digital twin");
  mobileStrip.innerHTML = `<button class="ac-mobile-btn ac-mobile-voice" type="button"><span class="ac-wave-bars" aria-hidden="true"><i></i><i></i><i></i></span><span>Talk Live</span></button><button class="ac-mobile-btn ac-mobile-chat" type="button">Chat</button>`;

  const panel = document.createElement('div');
  panel.className = 'ac-drawer';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'ac-drawer-title');
  panel.innerHTML = `<div class="ac-drawer-glass" aria-hidden="true"></div><div class="ac-header"><div class="ac-header-title" id="ac-drawer-title"><span class="ac-header-dot" id="ac-dot"></span>Ask Simon</div><div class="ac-header-actions"><span class="ac-status" id="ac-status">Ready</span><button class="ac-btn" id="ac-voice-toggle" type="button" title="Real-time voice mode">Voice</button><button class="ac-btn" id="ac-save">Save</button><button class="ac-btn" id="ac-clear">Clear</button><button class="ac-btn" id="ac-close">✕</button></div></div><div class="ac-debug" id="ac-debug"><div class="ac-debug-row"><span class="ac-debug-label">Temporal</span><span class="ac-debug-chip dim" id="ac-debug-state">No temporal window yet</span></div><div class="ac-debug-row"><span class="ac-debug-chip" id="ac-debug-reference">Reference time: pending</span><span class="ac-debug-chip" id="ac-debug-window">Resolved window: pending</span></div><div class="ac-debug-note" id="ac-debug-note">The backend resolves relative hints like “去年” or “past three years” into a request-scoped publication-time window.</div></div><div class="ac-body" id="ac-body"><div class="ac-msg ac-msg-agent">Hi, I'm Simon's digital twin, not Simon himself. Ask me about architecture, AI, career, or Simon's past work.</div></div><div class="ac-disclaimer">This digital twin only answers from Simon's past work and may be inaccurate. It does not speak for Simon. / 此数字分身仅基于 Simon 过去的产出回答，不代表 Simon 本人，请自行核查事实。 · <a class="ac-support-link" id="ac-support-link" href="https://buymeacoffee.com/simonsterrific" target="_blank" rel="noopener noreferrer">Buy Simon a coffee ↗</a></div><div class="ac-input-wrap"><textarea class="ac-input" id="ac-input" rows="1" placeholder="Ask about Simon's past work..."></textarea><button class="ac-voice-btn" id="ac-voice-btn" type="button" aria-label="Voice mode" title="Switch to real-time voice mode"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg></button><button class="ac-send" id="ac-send" aria-label="Send"><svg viewBox="0 0 24 24"><path fill="oklch(10% 0.012 55)" d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg></button></div>`;

  document.body.appendChild(scrim);
  document.body.appendChild(stripBtn);
  document.body.appendChild(edgeDock);
  document.body.appendChild(mobileStrip);
  document.body.appendChild(panel);

  const bodyEl = document.getElementById('ac-body');
  const inputEl = document.getElementById('ac-input');
  const sendBtn = document.getElementById('ac-send');
  const voiceToggleBtn = document.getElementById('ac-voice-toggle');
  const voiceInputBtn = document.getElementById('ac-voice-btn');
  const closeBtn = document.getElementById('ac-close');
  const clearBtn = document.getElementById('ac-clear');
  const saveBtn = document.getElementById('ac-save');
  const supportLinkEl = document.getElementById('ac-support-link');
  if (supportLinkEl) {
    supportLinkEl.addEventListener('click', function () {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'support_click', { placement: 'agent_modal' });
      }
    });
  }
  const statusEl = document.getElementById('ac-status');
  const dotEl = document.getElementById('ac-dot');
  const debugStateEl = document.getElementById('ac-debug-state');
  const debugReferenceEl = document.getElementById('ac-debug-reference');
  const debugWindowEl = document.getElementById('ac-debug-window');
  const debugNoteEl = document.getElementById('ac-debug-note');

  let isOpen = false, isStreaming = false;
  let pendingEntryContext = null;
  let lastHealth = null;
  let healthPromise = null;
  resetTemporalDebugPanel();

  // ─── Markdown Renderer ────────────────────────────────────

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // Allow only safe URL schemes in rendered markdown. Rejects javascript:/data:
  // and attribute-breaking characters — important because source-popup content
  // can be untrusted web/Input text, not just Simon's own material.
  function mdUrl(raw) {
    const u = String(raw).trim();
    if (/["'`\s]/.test(u)) return '';
    if (/^(https?:\/\/|mailto:)/i.test(u)) return u;
    if (/^(#|\/|\.\.?\/)/.test(u)) return u;
    return '';
  }

  // Labels for the three evidence streams a source can come from.
  function sourceKindLabel(kind, zh) {
    if (kind === 'input') return zh ? '收藏素材' : 'Collected';
    if (kind === 'web') return zh ? '网络' : 'Web';
    return zh ? 'Simon 原创' : "Simon's work";
  }

  /**
   * Source popup: shows a source's title, stream (Output/Input/Web), retrieved
   * (truncated) text content, and a link when a public URL is available.
   * Rendered inside the drawer panel so it stacks above the drawer's own content
   * without the drawer's z-index/overflow clipping it. One popup at a time.
   */
  function openSourcePopup(source, index, zh) {
    const existing = panel.querySelector('.ac-source-popup');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.className = 'ac-source-popup';

    const card = document.createElement('div');
    card.className = 'ac-source-popup-card';

    const header = document.createElement('div');
    header.className = 'ac-source-popup-header';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'ac-source-popup-titlewrap';
    const badge = document.createElement('span');
    badge.className = 'ac-source-badge ac-source-badge-' + (source.kind || 'output');
    badge.textContent = sourceKindLabel(source.kind, zh);
    const titleEl = document.createElement('div');
    titleEl.className = 'ac-source-popup-title';
    titleEl.textContent = (index != null ? '[' + index + '] ' : '') +
      (source.title || (zh ? '未命名来源' : 'Untitled source'));
    const meta = [source.podcast, source.guest].filter(Boolean).join(' · ');
    titleWrap.appendChild(badge);
    titleWrap.appendChild(titleEl);
    if (meta) {
      const metaEl = document.createElement('div');
      metaEl.className = 'ac-source-popup-meta';
      metaEl.textContent = meta;
      titleWrap.appendChild(metaEl);
    }
    const closeBtn = document.createElement('button');
    closeBtn.className = 'ac-source-popup-close';
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', zh ? '关闭' : 'Close');
    closeBtn.textContent = '✕';
    header.appendChild(titleWrap);
    header.appendChild(closeBtn);

    const body = document.createElement('div');
    body.className = 'ac-source-popup-body ac-md';
    if (source.content && String(source.content).trim()) {
      // Render the retrieved text as markdown, same as chat messages. Content
      // can be untrusted (web/Input) — renderMarkdown escapes HTML and mdUrl
      // blocks unsafe link/image schemes.
      body.innerHTML = renderMarkdown(String(source.content), false);
    } else {
      body.textContent = zh ? '该来源没有可显示的文本内容。' : 'No text content available for this source.';
    }
    if (source.truncated) {
      const note = document.createElement('div');
      note.className = 'ac-source-popup-note';
      note.textContent = zh ? '内容已截断。' : 'Content truncated.';
      body.appendChild(note);
    }

    card.appendChild(header);
    card.appendChild(body);
    if (source.url) {
      const link = document.createElement('a');
      link.className = 'ac-source-popup-link';
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = zh ? '查看原始来源 ↗' : 'View original source ↗';
      card.appendChild(link);
    }
    overlay.appendChild(card);
    panel.appendChild(overlay);
    window.dispatchEvent(new CustomEvent('simon-chat:source-popup', { detail: { open: true } }));

    function close() {
      overlay.remove();
      document.removeEventListener('keydown', onKey);
      window.dispatchEvent(new CustomEvent('simon-chat:source-popup', { detail: { open: false } }));
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);
  }

  /**
   * Line-based list builder: unordered + ordered lists, indent-based nesting,
   * and task items (`- [ ]` / `- [x]`). Operates on already-inline-formatted
   * text; non-list lines pass through untouched.
   */
  function buildLists(src) {
    const lines = src.split('\n');
    const out = [];
    const stack = []; // { type: 'ul'|'ol', indent: number }
    function closeToLen(len) {
      while (stack.length > len) out.push('</li></' + stack.pop().type + '>');
    }
    const listRe = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
    for (const line of lines) {
      const m = line.match(listRe);
      if (!m) { closeToLen(0); out.push(line); continue; }
      const indent = m[1].replace(/\t/g, '  ').length;
      const type = /\d/.test(m[2]) ? 'ol' : 'ul';
      let content = m[3];
      const task = /^[-*+]/.test(m[2]) ? content.match(/^\[([ xX])\]\s+(.*)$/) : null;
      let liOpen = '<li>';
      if (task) {
        const done = task[1].toLowerCase() === 'x';
        liOpen = '<li class="ac-task-item">';
        content = '<span class="ac-task' + (done ? ' ac-task-done' : '') + '">' +
          (done ? '☑' : '☐') + '</span> ' + task[2];
      }
      while (stack.length && indent < stack[stack.length - 1].indent) {
        out.push('</li></' + stack.pop().type + '>');
      }
      if (!stack.length || indent > stack[stack.length - 1].indent) {
        out.push('<' + type + '>');
        stack.push({ type: type, indent: indent });
        out.push(liOpen + content);
      } else if (stack[stack.length - 1].type !== type) {
        out.push('</li></' + stack.pop().type + '>');
        out.push('<' + type + '>');
        stack.push({ type: type, indent: indent });
        out.push(liOpen + content);
      } else {
        out.push('</li>' + liOpen + content);
      }
    }
    closeToLen(0);
    // Drop newlines sitting purely between list structural tags for clean HTML.
    return out.join('\n').replace(/\n(?=<\/?(?:ul|ol|li)\b)/g, '');
  }

  /**
   * Lightweight Markdown → HTML.
   * `inlineOnly: true` = only bold/italic/code/link (safe during streaming).
   * `inlineOnly: false` = full render (headings, lists, code blocks, etc.).
   */
  function renderMarkdown(text, inlineOnly) {
    // ── Step 1: Extract fenced code blocks before escaping ──
    const codeBlocks = [];
    let html = text.replace(/```(\w*)\n([\s\S]*?)```/g, function (_, lang, code) {
      const id = codeBlocks.length;
      codeBlocks.push({ lang: lang || '', code: code.trimEnd() });
      return '\x00CODE' + id + '\x00';
    });

    // ── Step 2: Escape remaining HTML ──
    html = escapeHtml(html);

    // ── Step 3: Restore code blocks as <pre><code> ──
    html = html.replace(/\x00CODE(\d+)\x00/g, function (_, id) {
      const cb = codeBlocks[parseInt(id)];
      return '<pre><code>' + cb.code + '</code></pre>';
    });

    // ── Step 4: Inline formatting ──
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
    html = html.replace(/~~(.+?)~~/g, '<del>$1</del>');
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
    // Underscore emphasis only at word boundaries, so snake_case is left intact.
    html = html.replace(/(^|[^\w`])_(?=\S)(.+?)_(?=$|[^\w`])/g, '$1<em>$2</em>');
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    // Images before links so ![alt](url) is not consumed by the link rule.
    html = html.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (m, alt, url) {
      const safe = mdUrl(url);
      return safe ? '<img src="' + safe + '" alt="' + alt + '" loading="lazy">' : escapeHtml('![' + alt + '](' + url + ')');
    });
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (m, txt, url) {
      const safe = mdUrl(url);
      return safe ? '<a href="' + safe + '" target="_blank" rel="noopener">' + txt + '</a>' : txt;
    });

    if (inlineOnly) return html;

    // ── Step 4.5: Tables (before paragraph wrapping, after inline formatting) ──
    const tableRowRe = /^\|.+\|$/;
    const tableSepRe = /^\|[-: |]+\|$/;
    const lines = html.split('\n');
    let i = 0;
    while (i < lines.length) {
      // Look for table start: header row followed by separator row
      if (tableRowRe.test(lines[i]) && i + 1 < lines.length && tableSepRe.test(lines[i + 1])) {
        const headerRow = lines[i];
        const sepRow = lines[i + 1];
        const dataRows = [];
        let j = i + 2;
        while (j < lines.length && tableRowRe.test(lines[j])) {
          dataRows.push(lines[j]);
          j++;
        }
        // Build <table>
        const parseRow = (row) => row.replace(/^\||\|$/g, '').split('|');
        const headerCells = parseRow(headerRow);
        // Detect alignment from separator (skip for simplicity — use default)
        let tbl = '<table><thead><tr>';
        headerCells.forEach(cell => { tbl += '<th>' + cell.trim() + '</th>'; });
        tbl += '</tr></thead>';
        if (dataRows.length) {
          tbl += '<tbody>';
          dataRows.forEach(row => {
            tbl += '<tr>';
            parseRow(row).forEach(cell => { tbl += '<td>' + cell.trim() + '</td>'; });
            tbl += '</tr>';
          });
          tbl += '</tbody>';
        }
        tbl += '</table>';
        lines.splice(i, j - i, tbl);
        i++; // skip past the inserted table
      } else {
        i++;
      }
    }
    html = lines.join('\n');

    // ── Step 5: Block-level formatting ──
    // Blockquotes
    html = html.replace(/^&gt;\s?(.*)$/gm, '<blockquote>$1</blockquote>');
    html = html.replace(/<\/blockquote>\n<blockquote>/g, '<br>');

    // Horizontal rules
    html = html.replace(/^(---|\*\*\*|___)$/gm, '<hr>');

    // Headings (must be after blockquote to avoid matching > inside)
    html = html.replace(/^###### (.+)$/gm, '<h6>$1</h6>');
    html = html.replace(/^##### (.+)$/gm, '<h5>$1</h5>');
    html = html.replace(/^#### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

    // Lists — ordered + unordered + indent nesting + task items.
    html = buildLists(html);

    // Paragraphs: wrap text blocks only — keep lists/headings outside <p>
    html = html.split(/\n\n+/).map(function (chunk) {
      const trimmed = chunk.trim();
      if (!trimmed) return '';
      if (/^<(ul|ol|h[1-6]|pre|table|blockquote|hr)\b/.test(trimmed)) return trimmed;
      if (/<(ul|ol|h[1-6]|pre|table|blockquote|hr)\b/.test(trimmed)) {
        return trimmed.split(/\n(?=<(?:ul|ol|h[1-6]|pre|table|blockquote|hr)\b)/).map(function (part) {
          part = part.trim();
          if (!part) return '';
          if (/^<(ul|ol|h[1-6]|pre|table|blockquote|hr)\b/.test(part)) return part;
          return '<p>' + part.replace(/\n/g, '<br>') + '</p>';
        }).filter(Boolean).join('\n');
      }
      return '<p>' + trimmed.replace(/\n/g, '<br>') + '</p>';
    }).filter(Boolean).join('\n');

    return html;
  }

  function renderStreamingMarkdown(text) {
    const fenceCount = (text.match(/```/g) || []).length;
    const safeText = fenceCount % 2 === 1 ? text + '\n```' : text;
    return renderMarkdown(safeText, false);
  }

  // ─── Helpers ──────────────────────────────────────────────

  const finePointerMq = window.matchMedia('(hover: hover) and (pointer: fine)');
  let inFluidZone = false;
  let fluidHitEl = null;
  let tapHintEl = null;

  function isMobileLayout() {
    return window.matchMedia('(max-width: 480px)').matches;
  }

  function setMobileScrollLock(locked) {
    if (!isMobileLayout()) return;
    document.documentElement.style.overflow = locked ? 'hidden' : '';
    document.body.style.overflow = locked ? 'hidden' : '';
  }

  function pointInFluid(clientX, clientY) {
    const host = document.getElementById('hero-fluid');
    if (!host) return false;
    const rect = host.getBoundingClientRect();
    return clientX >= rect.left && clientX <= rect.right &&
      clientY >= rect.top && clientY <= rect.bottom;
  }

  function setFluidAttract(clientX, clientY, active) {
    const host = document.getElementById('hero-fluid');
    if (!host || !window.__heroFluid) return;
    if (!active) {
      window.__heroFluid.setAttract(0, 0, false);
      return;
    }
    const rect = host.getBoundingClientRect();
    window.__heroFluid.setAttract(clientX - rect.left, clientY - rect.top, true);
  }

  function updateFluidZone(clientX, clientY) {
    const host = document.getElementById('hero-fluid');
    if (!host || !finePointerMq.matches) return;
    const inside = pointInFluid(clientX, clientY);
    if (inside === inFluidZone && inside) {
      setFluidAttract(clientX, clientY, !isOpen);
      return;
    }
    inFluidZone = inside;
    document.body.classList.toggle('fluid-zone', inside && !isOpen);
    setFluidAttract(clientX, clientY, inside && !isOpen);
  }

  function clearFluidZone() {
    inFluidZone = false;
    document.body.classList.remove('fluid-zone');
    setFluidAttract(0, 0, false);
  }

  function showClickRipple(x, y) {
    const el = document.createElement('div');
    el.className = 'ac-click-ripple';
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 650);
  }

  function hideTapHint() {
    if (!tapHintEl) return;
    tapHintEl.classList.add('ac-hidden');
    try { localStorage.setItem('ac-tap-hint-dismissed', '1'); } catch (_) { /* ignore */ }
  }

  function openFromFluidField(clientX, clientY, preferText) {
    hideTapHint();
    showClickRipple(clientX, clientY);
    if (preferText) {
      openPanel();
    } else {
      window.dispatchEvent(new CustomEvent('simon-chat:open-voice'));
    }
  }

  function initFluidEntry() {
    const host = document.getElementById('hero-fluid');
    if (!host || host.querySelector('.ac-fluid-hit')) return;

    fluidHitEl = document.createElement('button');
    fluidHitEl.type = 'button';
    fluidHitEl.className = 'ac-fluid-hit';
    fluidHitEl.setAttribute('aria-label', "Ask Simon's digital twin");

    try {
      if (!localStorage.getItem('ac-tap-hint-dismissed')) {
        tapHintEl = document.createElement('span');
        tapHintEl.className = 'ac-fluid-tap-hint';
        tapHintEl.textContent = document.getElementById('knowledge-constellation-controls') ? 'EXPLORE OR TALK' : 'TAP TO ASK';
        host.appendChild(tapHintEl);
      }
    } catch (_) { /* ignore */ }

    // Inject Hero Dual-Entry Glass Pill (Talk Live + Chat) cleanly into .hero-bottom
    const heroBottom = document.querySelector('#hero .hero-bottom');
    if (heroBottom && !heroBottom.querySelector('.ac-hero-dock')) {
      const heroDock = document.createElement('div');
      heroDock.className = 'ac-hero-dock';
      heroDock.setAttribute('role', 'group');
      heroDock.setAttribute('aria-label', "Talk live or chat with Simon's digital twin");
      heroDock.innerHTML = `<button class="ac-dock-voice" type="button"><span class="ac-wave-bars" aria-hidden="true"><i></i><i></i><i></i></span><span>TALK LIVE</span></button><span class="ac-dock-sep" aria-hidden="true"></span><button class="ac-dock-chat" type="button">Chat</button>`;
      const scrollHint = heroBottom.querySelector('.hero-scroll');
      if (scrollHint) heroBottom.insertBefore(heroDock, scrollHint);
      else heroBottom.appendChild(heroDock);
      document.body.classList.add('ac-dock-mounted');

      const dockVoiceBtn = heroDock.querySelector('.ac-dock-voice');
      const dockChatBtn = heroDock.querySelector('.ac-dock-chat');
      if (dockVoiceBtn) {
        dockVoiceBtn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          openFromFluidField(ev.clientX, ev.clientY, false);
        });
      }
      if (dockChatBtn) {
        dockChatBtn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          openFromFluidField(ev.clientX, ev.clientY, true);
        });
      }
    }

    // Track when visitor scrolls past #hero to reveal the subtle right-edge ear-tab
    const heroEl = document.getElementById('hero');
    if (heroEl && typeof IntersectionObserver === 'function') {
      const heroObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          document.body.classList.toggle('ac-past-hero', !entry.isIntersecting);
        });
      }, { threshold: 0.12 });
      heroObs.observe(heroEl);
    }

    host.appendChild(fluidHitEl);

    fluidHitEl.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (window.__heroFluid && typeof window.__heroFluid.handlePointerClick === 'function' && window.__heroFluid.handlePointerClick(e.clientX, e.clientY)) return;
      openFromFluidField(e.clientX, e.clientY);
    });

    host.addEventListener('mouseenter', function () {
      if (finePointerMq.matches && !isOpen) document.body.classList.add('fluid-zone');
    }, { passive: true });

    host.addEventListener('mouseleave', function () {
      if (!finePointerMq.matches || isOpen) return;
      clearFluidZone();
    }, { passive: true });
  }

  function initContactEntry() {
    const row = document.querySelector('#contact .contact-row');
    if (!row || row.querySelector('.ac-contact-entry')) return;
    const link = document.createElement('a');
    link.href = '#';
    link.className = 'contact-link ac-contact-entry';
    link.textContent = 'Ask Digital Twin';
    link.addEventListener('click', function (e) {
      e.preventDefault();
      openPanel();
    });
    row.appendChild(link);
  }

  function scrollBottom() {
    bodyEl.scrollTop = bodyEl.scrollHeight;
  }

  function setStatus(text, cls) {
    statusEl.textContent = text;
    statusEl.className = 'ac-status' + (cls ? ' ' + cls : '');
  }

  function formatTemporalDateTime(value) {
    if (!value) return 'pending';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    }).format(date);
  }

  function formatTemporalRange(constraint) {
    if (!constraint) return 'No temporal window yet';
    const start = constraint.start ? formatTemporalDateTime(constraint.start) : 'unknown';
    const end = constraint.end ? formatTemporalDateTime(constraint.end) : 'unknown';
    return start + ' → ' + end;
  }

  function formatTemporalDateShort(value) {
    if (!value) return 'unknown';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  }

  function formatTemporalTransientMessage(payload, isZh) {
    const constraint = payload && payload.temporal_constraint ? payload.temporal_constraint : null;
    if (!constraint) return null;
    const start = constraint.start ? formatTemporalDateShort(constraint.start) : 'unknown';
    const end = constraint.end ? formatTemporalDateShort(constraint.end) : 'unknown';
    const hint = constraint.matched_text || constraint.kind || '';
    if (isZh) {
      return hint
        ? '检索范围：' + start + ' 至 ' + end + '（匹配「' + hint + '」）'
        : '检索范围：' + start + ' 至 ' + end;
    }
    return hint
      ? 'Scoping search to ' + start + ' – ' + end + ' (matched “' + hint + '”)'
      : 'Scoping search to ' + start + ' – ' + end;
  }

  function isDebugMode() {
    return !!window.AGENT_CHAT_DEBUG;
  }

  function updateTemporalDebugPanel(payload) {
    const constraint = payload && payload.temporal_constraint ? payload.temporal_constraint : null;
    const applied = payload && payload.applied ? payload.applied : false;
    const referenceTime = payload && payload.reference_time ? payload.reference_time : null;
    const searchQuery = payload && payload.search_query ? payload.search_query : '';
    const source = constraint ? (constraint.matched_text || constraint.kind || 'temporal hint') : 'none';
    const debugEl = document.getElementById('ac-debug');

    if (debugStateEl) {
      debugStateEl.textContent = constraint
        ? (constraint.mode === 'hard' ? 'Temporal window active' : 'Temporal window soft')
        : 'No temporal window yet';
    }
    if (debugReferenceEl) {
      debugReferenceEl.textContent = 'Reference time: ' + formatTemporalDateTime(referenceTime);
    }
    if (debugWindowEl) {
      debugWindowEl.textContent = 'Resolved window: ' + formatTemporalRange(constraint);
      debugWindowEl.className = 'ac-debug-chip' + (applied ? '' : ' dim');
    }
    if (debugNoteEl) {
      const queryText = searchQuery ? (' Query: ' + searchQuery) : '';
      debugNoteEl.textContent = source === 'none'
        ? 'The backend did not detect an explicit time hint in this query.'
      : 'Matched hint: ' + source + '. ' + (applied
          ? 'The output KB search is already filtered by this window.'
          : 'The backend parsed a temporal window but has not applied it yet.') + queryText;
    }
    if (debugEl) {
      if (isDebugMode() && constraint) debugEl.classList.add('ac-debug-active');
      else debugEl.classList.remove('ac-debug-active');
    }
  }

  function resetTemporalDebugPanel() {
    updateTemporalDebugPanel({
      reference_time: null,
      temporal_constraint: null,
      applied: false,
      search_query: '',
    });
  }

  function appendMessage(role, html) {
    const div = document.createElement('div');
    div.className = 'ac-msg ac-msg-' + role + (role === 'agent' ? ' ac-md' : '');
    div.innerHTML = html;
    bodyEl.appendChild(div);
    scrollBottom();
    return div;
  }

  function appendThought(text) {
    const div = document.createElement('div');
    div.className = 'ac-thought';
    div.textContent = text;
    bodyEl.appendChild(div);
    scrollBottom();
    return div;
  }

  function appendToolCard(toolName, toolArgs, toolCallId, language) {
    const icons = {
      list_directory:'📂', read_file:'📄', search_content:'🔎', read_index:'📋',
      get_metadata:'ℹ️', search_knowledge:'🔎', read_chunk:'📄'
    };
    const verbSets = {
      en: {
        list_directory:'Browsing', read_file:'Reading', search_content:'Searching',
        read_index:'Reading index', get_metadata:'Metadata',
        search_knowledge:'Searching knowledge', read_chunk:'Reading source'
      },
      zh: {
        list_directory:'浏览目录', read_file:'读取文件', search_content:'搜索内容',
        read_index:'读取索引', get_metadata:'读取元数据',
        search_knowledge:'检索知识库', read_chunk:'读取原文'
      }
    };
    const locale = language === 'zh' ? 'zh' : 'en';
    const verbs = verbSets[locale];
    const target = toolArgs && toolArgs.path !== undefined ? (toolArgs.path || (locale === 'zh' ? '根目录' : 'root'))
      : (toolArgs && toolArgs.pattern ? '"' + toolArgs.pattern + '"'
      : (toolArgs && toolArgs.query ? '"' + toolArgs.query + '"'
      : (toolArgs && toolArgs.chunk_id ? toolArgs.chunk_id : '')));

    const card = document.createElement('div');
    card.className = 'ac-tool-card';
    card.innerHTML = `<div class="ac-tool-card-header"><span class="ac-tool-icon">${icons[toolName]||'⚙'}</span><span class="ac-tool-label">${verbs[toolName]||toolName}${target?': '+target:''}</span><span class="ac-tool-chevron">▼</span></div><div class="ac-tool-card-body"></div>`;
    const resultBody = card.querySelector('.ac-tool-card-body');
    if (toolCallId) resultBody.dataset.toolCallId = toolCallId;
    card.querySelector('.ac-tool-card-header').addEventListener('click', function () {
      card.classList.toggle('expanded');
    });
    bodyEl.appendChild(card);
    scrollBottom();
    return resultBody;
  }

  function fillToolResult(body, resultText, language) {
    if (!body) return;
    const isZh = language === 'zh';
    const cnt = extractMatchCount(resultText);
    let html = '';
    if (cnt !== null) html += `<div class="ac-match-count">${isZh ? '找到' : 'Found'} ${cnt} ${isZh ? '项' : 'items'}</div>`;
    const lines = resultText.split('\n').filter(l => l.trim());
    const preview = lines.slice(0, 10);
    html += preview.map(l => `<div class="ac-result-line">${escapeHtml(l.slice(0,200))}</div>`).join('');
    if (lines.length > 10) html += `<div class="ac-truncated">+ ${lines.length - 10} ${isZh ? '行' : 'more lines'}</div>`;
    if (!html) html = `<div class="ac-result-line">${isZh ? '没有可展示的结果。' : 'No displayable result.'}</div>`;
    body.innerHTML = html;
  }

  function formatToolResult(result) {
    if (typeof result === 'string') return result;
    if (!result || typeof result !== 'object') return '';
    if (result.error) return 'Error: ' + result.error;

    const lines = [];
    if (result.ok !== undefined) lines.push('Status: ' + (result.ok ? 'ok' : 'failed'));
    if (result.path !== undefined) lines.push('Path: ' + (result.path || 'root'));
    if (result.overview) lines.push('Overview: ' + result.overview);
    if (result.stats && typeof result.stats === 'object') {
      lines.push('Stats: ' + Object.entries(result.stats).map(([k, v]) => k + '=' + v).join(', '));
    }
    if (Array.isArray(result.core_viewpoints) && result.core_viewpoints.length) {
      lines.push('Core viewpoints:');
      result.core_viewpoints.slice(0, 6).forEach(v => lines.push('- ' + v));
    }
    if (Array.isArray(result.subtopics) && result.subtopics.length) {
      lines.push('Subtopics:');
      result.subtopics.slice(0, 8).forEach(t => {
        lines.push('- ' + (t.name || t.path || JSON.stringify(t)));
      });
    }
    if (Array.isArray(result.articles) && result.articles.length) {
      lines.push('Articles:');
      result.articles.slice(0, 8).forEach(a => {
        lines.push('- ' + (a.title || a.path || JSON.stringify(a)));
      });
    }
    if (Array.isArray(result.matches)) {
      lines.push('Found ' + (result.match_count || result.matches.length) + ' matches');
      result.matches.slice(0, 8).forEach(m => {
        lines.push('- ' + (m.file || '') + (m.line_number ? ':' + m.line_number : ''));
        if (m.context) lines.push('  ' + m.context.replace(/\n/g, ' / ').slice(0, 220));
      });
    }
    if (result.content) lines.push(result.content);
    if (Array.isArray(result.entries)) {
      result.entries.slice(0, 12).forEach(e => lines.push('- ' + e.type + ': ' + e.name));
    }

    return lines.length ? lines.join('\n') : JSON.stringify(result, null, 2);
  }

  function extractMatchCount(text) {
    return ((text.match(/Found\s+(\d+)\s+match/i) ||
             text.match(/(\d+)\s+(?:articles?|files?|items?|results?)/i) ||
             text.match(/total:\s*(\d+)/i)) || [])[1] | 0 || null;
  }

  function showTyping() {
    const div = document.createElement('div');
    div.className = 'ac-typing'; div.id = 'ac-typing';
    div.innerHTML = '<span></span><span></span><span></span>';
    bodyEl.appendChild(div); scrollBottom();
  }

  function hideTyping() {
    const el = document.getElementById('ac-typing');
    if (el) el.remove();
  }

  // ─── SSE Stream Handler ───────────────────────────────────

  async function sendMessage(query, options) {
    if (isStreaming) return;
    const opts = options && typeof options === 'object' ? options : {};
    const chatMode = opts.mode === 'voice' ? 'voice' : 'text';
    const externalSignal = opts.signal || null;
    if (pendingEntryContext) {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'chat_first_send', {
          entry_source: pendingEntryContext.source,
          node_id: pendingEntryContext.nodeId || undefined,
        });
      }
      pendingEntryContext = null;
    }
    isStreaming = true;
    resetTemporalDebugPanel();
    sendBtn.disabled = true;
    inputEl.disabled = true;
    dotEl.classList.add('thinking');
    setStatus('ANALYZING...', 'active');

    const userMsgDiv = appendMessage('user', escapeHtml(query));
    const userHistoryEntry = { role: 'user', content: query };
    history.push(userHistoryEntry);

    let agentMsgDiv = null;
    let agentText = '';
    let displayedAgentText = '';
    let pendingAgentText = '';
    let completionMeta = null;
    let streamFlushTimer = null;
    let streamRenderTimer = null;
    let lastStreamRenderAt = 0;
    let transientEl = null;
    let transientTextEl = null;
    let transientTimer = null;
    let realOutputStarted = false;
    let selectedSources = [];
    let sourcesLowConfidence = false;
    let sourcesWebAnswer = false;
    const toolResultBodies = new Map();
    let lastToolResultBody = null;
    let toolCount = 0, iteration = 0, firstEvent = false, lastThought = '';
    const transientMessageSets = {
      en: [
        'Connecting to Simon\'s knowledge base',
        'Reading the shape of the question',
        'Selecting the first thread to pull',
        'Waiting for the model to choose a move',
        'Checking which memory shelf matters',
        'Tracing the nearest topic cluster',
        'Looking for a useful entry point',
        'Separating context from noise',
        'Mapping the question to prior notes',
        'Warming up the retrieval path',
        'Finding the right level of detail',
        'Skimming the index before opening files',
        'Choosing between recall and precision',
        'Looking for Simon-shaped evidence',
        'Preparing the first grounded step',
        'Checking if this needs deeper reading',
        'Holding the answer until context lands',
        'Following the strongest signal',
        'Letting the knowledge base catch up',
        'Assembling the first pass of context',
        'Opening a narrow path through the archive',
        'Testing whether the question needs memory',
        'Measuring the distance to a useful answer',
        'Listening for the topic under the wording',
        'Scanning for the least noisy clue',
        'Pulling one reference thread at a time',
        'Framing the answer before writing it',
        'Sorting broad context into smaller pieces',
        'Weighing personal memory against general knowledge',
        'Narrowing the search window',
        'Aligning tone with the question',
        'Sketching a compact answer shape',
        'Collecting enough context to be precise',
        'Anchoring the response before it starts',
        'Filtering out the easy but weak answer',
        'Comparing nearby memories',
        'Marking the strongest source candidate',
        'Crossing off irrelevant branches',
        'Keeping the first answer from rushing out',
        'Building a small context map',
        'Turning the query into retrieval terms',
        'Reading between the prompt lines',
        'Watching for the first reliable signal',
        'Choosing a compact route through the notes',
        'Pulling context without flooding the answer',
        'Checking the archive before improvising',
        'Letting the first pass settle',
        'Threading memory into the response',
        'Searching for the practical angle',
        'Preparing a grounded opening',
        'Balancing specificity with speed',
        'Running a quick relevance check',
        'Looking past the obvious phrasing',
        'Settling on the answer\'s center of gravity',
        'Translating context into a useful reply',
        'Keeping the response tied to evidence',
        'Matching the question to Simon\'s timeline',
        'Waiting for the first solid foothold',
        'Moving from vague context to usable signal',
        'Folding the notes into a coherent path',
      ],
      zh: [
        '连接到 Simon 的知识库',
        '先看这个问题的形状',
        '挑出第一条线索',
        '等待模型决定下一步动作',
        '确认哪一层记忆最相关',
        '追踪最近的主题簇',
        '找一个合适的切入点',
        '把上下文和噪声分开',
        '问题正在映射到既有笔记',
        '检索路径开始预热',
        '判断细节应该下潜多深',
        '先扫一遍知识库索引',
        '在召回和精度之间找平衡',
        '寻找更像 Simon 的证据',
        '准备第一步可靠上下文',
        '判断是否需要深读文件',
        '先等上下文落地，再开始回答',
        '顺着最强信号往下找',
        '知识库正在跟上问题',
        '组装第一版上下文',
        '从档案里打开一条窄路',
        '先判断这个问题需不需要记忆',
        '量一下它离可用答案有多远',
        '听出措辞下面真正的话题',
        '扫掉噪声，留下最小线索',
        '一根线一根线往外抽',
        '先给答案搭一个形状',
        '把大块上下文拆小一点',
        '在个人记忆和常识之间称重',
        '缩小检索窗口',
        '让语气对齐问题',
        '给回答画一张小草图',
        '攒够上下文再保持精确',
        '先把回答锚住',
        '过滤掉容易但薄弱的答案',
        '对照几段相邻记忆',
        '标出最强的来源候选',
        '划掉无关分支',
        '先别让答案太快冲出来',
        '搭一张小型上下文地图',
        '把问题改写成检索词',
        '读一下提示词的弦外之音',
        '等第一个可靠信号出现',
        '选一条穿过笔记的短路径',
        '抽取上下文，但不淹没回答',
        '先查档案，再组织语言',
        '让第一轮判断沉一下',
        '把记忆线索织进回答',
        '寻找更实际的切面',
        '准备一个有依据的开头',
        '在速度和具体性之间找平衡',
        '做一次快速相关性检查',
        '越过问题表面的措辞',
        '找到回答的重心',
        '把上下文翻译成可用回答',
        '让回答贴着证据走',
        '匹配问题和 Simon 的时间线',
        '等一个扎实的落脚点',
        '从模糊上下文走向可用信号',
        '把笔记折成一条连贯路径',
      ],
    };
    const hasKana = /[\u3040-\u30ff\u31f0-\u31ff]/.test(query);
    const hasHangul = /[\uac00-\ud7af\u1100-\u11ff]/.test(query);
    const cjkCount = (query.match(/[\u4e00-\u9fff]/g) || []).length;
    const latinCount = (query.match(/[A-Za-z]/g) || []).length;
    const explicitLang = typeof opts.language === 'string' && opts.language && opts.language !== 'auto'
      ? opts.language
      : null;
    const queryLanguage = explicitLang
      || (hasKana ? 'ja' : hasHangul ? 'ko' : cjkCount >= Math.max(1, latinCount * 0.25) ? 'zh' : 'auto');
    const isZhQuery = queryLanguage === 'zh';
    const transientMessages = isZhQuery
      ? transientMessageSets.zh
      : transientMessageSets.en;
    let transientQueue = [];
    let temporalTransientShown = false;

    function shuffleMessages(messages) {
      const shuffled = messages.slice();
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
      }
      return shuffled;
    }

    function nextTransientMessage() {
      if (!transientQueue.length) {
        transientQueue = shuffleMessages(transientMessages);
      }
      return transientQueue.shift();
    }

    function refreshTransientTimeline() {
      if (!transientTextEl) return;
      const items = Array.from(transientTextEl.querySelectorAll('.ac-transient-item'));
      items.forEach(function (item, index) {
        const age = items.length - 1 - index;
        item.className = 'ac-transient-item' + (age === 0 ? ' current' : ' old-' + Math.min(age, 4));
      });
    }

    function startTransientStatus() {
      transientEl = document.createElement('div');
      transientEl.className = 'ac-transient';
      transientEl.innerHTML = '<div class="ac-transient-list"></div>';
      transientTextEl = transientEl.querySelector('.ac-transient-list');
      bodyEl.appendChild(transientEl);
      updateTransientStatus(nextTransientMessage());
      transientTimer = setInterval(function () {
        updateTransientStatus(nextTransientMessage());
      }, 2200);
      scrollBottom();
    }

    function updateTransientStatus(text, opts) {
      if (!transientTextEl || realOutputStarted) return;
      if (typeof options === 'object' && options && typeof options.onTransient === 'function') {
        options.onTransient(text);
      }
      const item = document.createElement('div');
      item.className = 'ac-transient-item current' + (opts && opts.temporal ? ' temporal' : '');
      item.textContent = text;
      transientTextEl.appendChild(item);
      while (transientTextEl.children.length > 5) {
        transientTextEl.firstElementChild.remove();
      }
      refreshTransientTimeline();
      scrollBottom();
    }

    function maybeShowTemporalTransient(payload) {
      if (temporalTransientShown || !payload || !payload.temporal_constraint) return;
      const msg = formatTemporalTransientMessage(payload, isZhQuery);
      if (!msg) return;
      temporalTransientShown = true;
      updateTransientStatus(msg, { temporal: true });
      if (isDebugMode()) updateTemporalDebugPanel(payload);
    }

    function stopTransientStatus() {
      realOutputStarted = true;
      const debugPanel = document.getElementById('ac-debug');
      if (debugPanel && !isDebugMode()) debugPanel.classList.remove('ac-debug-active');
      if (transientTimer !== null) {
        clearInterval(transientTimer);
        transientTimer = null;
      }
      if (transientEl) {
        transientEl.remove();
        transientEl = null;
        transientTextEl = null;
      }
    }

    startTransientStatus();

    function ensureAgentMessage() {
      stopTransientStatus();
      if (!agentMsgDiv) {
        agentMsgDiv = appendMessage('agent', '');
        agentMsgDiv.classList.add('ac-msg-streaming');
        setStatus('WRITING...', 'active');
      }
    }

    function renderStreamingText() {
      ensureAgentMessage();
      const now = performance.now();
      const renderNow = function () {
        streamRenderTimer = null;
        lastStreamRenderAt = performance.now();
        agentMsgDiv.innerHTML = renderStreamingMarkdown(displayedAgentText);
        scrollBottom();
      };

      if (now - lastStreamRenderAt >= STREAM_RENDER_MS) {
        if (streamRenderTimer !== null) {
          clearTimeout(streamRenderTimer);
          streamRenderTimer = null;
        }
        renderNow();
      } else if (streamRenderTimer === null) {
        streamRenderTimer = setTimeout(renderNow, STREAM_RENDER_MS - (now - lastStreamRenderAt));
      }
    }

    function scheduleStreamFlush() {
      if (streamFlushTimer === null) {
        streamFlushTimer = setTimeout(flushStreamText, STREAM_FLUSH_MS);
      }
    }

    function flushStreamText() {
      streamFlushTimer = null;
      if (!pendingAgentText) return;

      const nextSize = pendingAgentText.length > 600
        ? Math.min(480, pendingAgentText.length)
        : pendingAgentText[0] === '\n'
        ? 1
        : Math.min(STREAM_CHARS_PER_TICK, pendingAgentText.length);
      displayedAgentText += pendingAgentText.slice(0, nextSize);
      pendingAgentText = pendingAgentText.slice(nextSize);
      renderStreamingText();

      if (pendingAgentText) scheduleStreamFlush();
    }

    function queueStreamText(content) {
      if (!content) return;
      agentText += content;
      pendingAgentText += content;
      ensureAgentMessage();
      scheduleStreamFlush();
    }

    async function drainStreamText() {
      while (pendingAgentText) {
        if (streamFlushTimer !== null) {
          clearTimeout(streamFlushTimer);
          streamFlushTimer = null;
        }
        flushStreamText();
        await new Promise(resolve => setTimeout(resolve, STREAM_FLUSH_MS));
      }
      if (streamRenderTimer !== null) {
        clearTimeout(streamRenderTimer);
        streamRenderTimer = null;
      }
      if (agentMsgDiv) {
        agentMsgDiv.innerHTML = renderStreamingMarkdown(displayedAgentText);
        scrollBottom();
      }
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 120000);
      const onExternalAbort = () => controller.abort();
      if (externalSignal) {
        if (externalSignal.aborted) controller.abort();
        else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
      const resp = await fetch(BACKEND + '/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({
          query,
          history: history.slice(-MAX_HISTORY),
          model: 'default',
          language: queryLanguage,
          mode: chatMode,
        }, opts.routeHint ? { route_hint: opts.routeHint } : {})),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
      if (!resp.ok) throw new Error(`Server responded ${resp.status}`);

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      function processSSEBlock(block) {
        let currentEvent = '';
        const dataLines = [];
        for (const rawLine of block.split(/\r?\n/)) {
          const line = rawLine.trimEnd();
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
        if (!dataLines.length) return;
        try {
          handleSSEEvent(currentEvent, JSON.parse(dataLines.join('\n')));
        } catch { /* skip malformed SSE payload */ }
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() || '';
        blocks.forEach(processSSEBlock);
      }

      // Process remaining buffer
      buffer += decoder.decode();
      if (buffer.trim()) {
        processSSEBlock(buffer);
      }

      // ── DONE: finish paced stream, then apply full Markdown render ──
      if (agentMsgDiv && agentText.trim()) {
        await drainStreamText();
        agentMsgDiv.innerHTML = renderMarkdown(agentText, false);
        if (completionMeta && completionMeta.truncated) {
          const notice = document.createElement('div');
          notice.className = 'ac-truncation-notice';
          const timedOut = String(completionMeta.finish_reason || '').includes('timeout');
          if (timedOut) {
            notice.textContent = isZhQuery
              ? '\u56de\u7b54\u8fbe\u5230\u672c\u6b21\u751f\u6210\u65f6\u95f4\u4e0a\u9650\u3002\u4f60\u53ef\u4ee5\u56de\u590d\u201c\u7ee7\u7eed\u201d\u83b7\u53d6\u5269\u4f59\u5185\u5bb9\u3002'
              : 'This answer reached the generation time limit. Reply \u201ccontinue\u201d for the rest.';
          } else {
            notice.textContent = isZhQuery
              ? '\u56de\u7b54\u8fbe\u5230\u672c\u6b21\u8f93\u51fa\u957f\u5ea6\u4e0a\u9650\u3002\u4f60\u53ef\u4ee5\u56de\u590d\u201c\u7ee7\u7eed\u201d\u83b7\u53d6\u5269\u4f59\u5185\u5bb9\u3002'
              : 'This answer reached the output limit. Reply \u201ccontinue\u201d for the rest.';
          }
          agentMsgDiv.appendChild(notice);
        }
        if (selectedSources.length) {
          const bar = document.createElement('div');
          bar.className = 'ac-sources-bar';
          const label = document.createElement('span');
          label.className = 'ac-sources-label';
          label.textContent = isZhQuery ? '来源' : 'Sources';
          bar.appendChild(label);
          selectedSources.forEach((s, i) => {
            const chip = document.createElement('button');
            chip.className = 'ac-source-chip ac-source-chip-' + (s.kind || 'output');
            chip.type = 'button';
            chip.textContent = String(i + 1);
            chip.title = sourceKindLabel(s.kind, isZhQuery) + ' · ' + s.title;
            chip.setAttribute('aria-label', (isZhQuery ? '来源 ' : 'Source ') + (i + 1) + ': ' +
              sourceKindLabel(s.kind, isZhQuery) + ' · ' + s.title);
            chip.addEventListener('click', () => openSourcePopup(s, i + 1, isZhQuery));
            bar.appendChild(chip);
          });
          agentMsgDiv.appendChild(bar);
          if (sourcesWebAnswer) {
            const note = document.createElement('div');
            note.className = 'ac-sources-note';
            note.textContent = isZhQuery
              ? '本回答基于实时网络检索，非 Simon 本人的产出、收藏或观点。'
              : 'Based on live web search — not Simon\'s own work, collection, or view.';
            agentMsgDiv.appendChild(note);
          } else if (sourcesLowConfidence) {
            const note = document.createElement('div');
            note.className = 'ac-sources-note';
            note.textContent = isZhQuery
              ? '检索置信度较低，以上来源仅供参考。'
              : 'Low retrieval confidence — sources shown for reference only.';
            agentMsgDiv.appendChild(note);
          }
        }
        agentMsgDiv.classList.remove('ac-msg-streaming');
      }

      dotEl.classList.remove('thinking');
      setStatus('Ready', '');
      if (typeof opts.onDone === 'function') {
        opts.onDone(agentText, {
          language: queryLanguage,
          sources: selectedSources,
          lowConfidence: sourcesLowConfidence,
          webAnswer: sourcesWebAnswer,
        });
      }

    } catch (err) {
      if (streamFlushTimer !== null) clearTimeout(streamFlushTimer);
      if (streamRenderTimer !== null) clearTimeout(streamRenderTimer);
      stopTransientStatus();
      dotEl.classList.remove('thinking');
      hideTyping();
      const userCancelled = !!(externalSignal && externalSignal.aborted);
      if (!userCancelled) {
        setStatus(err.name === 'AbortError' ? 'TIMEOUT' : 'ERROR', 'error');
        appendMessage('system', err.name === 'AbortError' ? '⏱ Request timed out.' : '⚠ Connection lost.');
        console.error('[agent-chat]', err);
      } else {
        setStatus('Ready', '');
        // Speculative rollback: only roll back if cancelled before AI produced any spoken/text answer.
        const hasSpoken = typeof opts.hasSpoken === 'function' ? opts.hasSpoken() : false;
        if (!hasSpoken && !agentText.trim()) {
          if (userMsgDiv && userMsgDiv.parentNode) userMsgDiv.remove();
          const idx = history.lastIndexOf(userHistoryEntry);
          if (idx !== -1) history.splice(idx, 1);
        }
      }
      if (typeof opts.onError === 'function') opts.onError(err, { cancelled: userCancelled });
    } finally {
      hideTyping();
      isStreaming = false;
      sendBtn.disabled = false;
      inputEl.disabled = false;
      inputEl.focus();
      if (agentText.trim()) {
        history.push({ role: 'assistant', content: agentText });
        if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
      }
    }

    function handleSSEEvent(event, data) {
      console.log('[agent] SSE:', event, data);  // debug: verify events arrive
      if (!firstEvent) { firstEvent = true; hideTyping(); }

      switch (event) {
        case 'request_started':
          if (isDebugMode()) {
            updateTemporalDebugPanel({
              reference_time: data.reference_time || null,
              temporal_constraint: null,
              applied: false,
              search_query: '',
            });
          }
          break;

        case 'route_selected':
          maybeShowTemporalTransient({
            reference_time: data.reference_time || null,
            temporal_constraint: data.temporal_constraint || null,
            applied: false,
            search_query: data.search_query || data.effective_query || '',
          });
          break;

        case 'context_ready':
          if (data.input_retrieval_status) {
            const current = debugStateEl ? debugStateEl.textContent : '';
            if (current && current.indexOf('Temporal') === -1 && current.indexOf('No temporal') === -1) {
              break;
            }
          }
          break;

        case 'thought': {
          const t = (data.content || '').trim();
          if (!realOutputStarted) {
            if (t && t !== lastThought) {
              lastThought = t;
            }
            setStatus('ANALYZING...', 'active');
            break;
          }
          if (t && t !== lastThought) {
            lastThought = t;
            iteration++;
            appendThought('💭 ' + t);
            setStatus('ROUND ' + iteration + '/8', 'active');
          }
          break;
        }

        case 'tool_call':
          stopTransientStatus();
          toolCount++;
          lastToolResultBody = appendToolCard(data.tool, data.arguments, data.tool_call_id || String(toolCount), queryLanguage);
          if (data.tool_call_id) toolResultBodies.set(data.tool_call_id, lastToolResultBody);
          setStatus(iteration ? 'ROUND ' + iteration + '/8 · SEARCHING' : 'SEARCHING', 'active');
          break;

        case 'tool_result':
          stopTransientStatus();
          fillToolResult(
            (data.tool_call_id && toolResultBodies.get(data.tool_call_id)) || lastToolResultBody,
            formatToolResult(data.result),
            queryLanguage
          );
          setStatus(iteration ? 'ROUND ' + iteration + '/8 · ANALYZING' : 'ANALYZING', 'active');
          break;

        case 'evidence_selected':
          if (Array.isArray(data.sources)) {
            // Preserve backend order (grouped by stream: output → input → web).
            selectedSources = data.sources.filter((s) => s && s.title);
            sourcesLowConfidence = data.low_confidence === true;
            sourcesWebAnswer = data.web_answer === true;
            if (typeof opts.onSources === 'function') {
              opts.onSources(selectedSources, {
                language: queryLanguage,
                lowConfidence: sourcesLowConfidence,
                webAnswer: sourcesWebAnswer,
              });
            }
          }
          break;

        case 'chunk':
          queueStreamText(data.content || '');
          if (typeof opts.onChunk === 'function' && data.content) {
            opts.onChunk(data.content, queryLanguage);
          }
          break;

        case 'rollback':
          // 后端发现之前发送的 chunk 其实是思考过程，需要清除
          if (typeof opts.onRollback === 'function') opts.onRollback();
          if (agentMsgDiv) {
            agentMsgDiv.remove();
            agentMsgDiv = null;
            agentText = '';
            displayedAgentText = '';
            pendingAgentText = '';
            if (streamFlushTimer !== null) {
              clearTimeout(streamFlushTimer);
              streamFlushTimer = null;
            }
            if (streamRenderTimer !== null) {
              clearTimeout(streamRenderTimer);
              streamRenderTimer = null;
            }
          }
          break;

        case 'done':
          completionMeta = data;
          maybeShowTemporalTransient({
            reference_time: data.retrieval && data.retrieval.reference_time ? data.retrieval.reference_time : null,
            temporal_constraint: data.retrieval && data.retrieval.temporal_filter ? data.retrieval.temporal_filter : null,
            applied: !!(data.retrieval && data.retrieval.temporal_filter_applied),
            search_query: data.retrieval && data.retrieval.search_query ? data.retrieval.search_query : '',
          });
          break;  // full Markdown applied in outer block

        case 'heartbeat':
          if (!realOutputStarted) {
            updateTransientStatus(nextTransientMessage());
          }
          setStatus('THINKING...', 'active');
          break;

        case 'error':
          stopTransientStatus();
          dotEl.classList.remove('thinking');
          setStatus('ERROR', 'error');
          appendMessage('system', '⚠ ' + (data.message || 'Something went wrong.'));
          break;
      }
    }
  }

  // ─── UI Events ────────────────────────────────────────────

  const INPUT_MAX_HEIGHT = 132;

  function fitInputHeight() {
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(inputEl.scrollHeight, INPUT_MAX_HEIGHT) + 'px';
  }

  function applyInitialQuery(initialQuery) {
    if (typeof initialQuery !== 'string' || !initialQuery.trim()) return;
    inputEl.value = initialQuery.trim().slice(0, 1000);
    fitInputHeight();
  }

  function openPanel(options) {
    const opts = options && typeof options === 'object' ? options : {};
    applyInitialQuery(opts.initialQuery);
    if (opts.source) {
      pendingEntryContext = {
        source: String(opts.source).slice(0, 80),
        nodeId: typeof opts.nodeId === 'string' ? opts.nodeId.slice(0, 80) : null,
      };
    }
    if (isOpen) {
      inputEl.focus({ preventScroll: true });
      return;
    }
    isOpen = true;
    hideTapHint();
    clearFluidZone();
    scrim.classList.add('ac-open');
    panel.classList.add('ac-open');
    document.body.classList.add('ac-drawer-open');
    setMobileScrollLock(true);
    panel.setAttribute('aria-hidden', 'false');
    if (!opts.skipFocus) {
      inputEl.focus({ preventScroll: true });
    }
    window.dispatchEvent(new CustomEvent('simon-chat:state', { detail: { open: true } }));
  }
  function closePanel() {
    if (!isOpen) return;
    isOpen = false;
    scrim.classList.remove('ac-open');
    panel.classList.remove('ac-open');
    document.body.classList.remove('ac-drawer-open');
    setMobileScrollLock(false);
    panel.setAttribute('aria-hidden', 'true');
    window.dispatchEvent(new CustomEvent('simon-chat:state', { detail: { open: false } }));
  }
  function formatTimestamp(date) {
    const pad = n => String(n).padStart(2, '0');
    return date.getFullYear() + '-' +
      pad(date.getMonth() + 1) + '-' +
      pad(date.getDate()) + '_' +
      pad(date.getHours()) + '-' +
      pad(date.getMinutes()) + '-' +
      pad(date.getSeconds());
  }
  function saveChatMarkdown() {
    const now = new Date();
    const turns = history.filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.content);
    if (!turns.length) {
      setStatus('EMPTY', 'error');
      setTimeout(() => setStatus('Ready', ''), 1200);
      return;
    }

    const lines = [
      "# Simon's Digital Twin Chat Export",
      '',
      '- Exported: ' + now.toLocaleString(),
      "- Source: Simon's Digital Twin",
      '',
      '---',
      '',
    ];

    turns.forEach(function (m) {
      lines.push('## ' + (m.role === 'user' ? 'User' : "Simon's Digital Twin"));
      lines.push('');
      lines.push(m.content.trim());
      lines.push('');
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ask-simon-chat-' + formatTimestamp(now) + '.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatus('SAVED', 'active');
    setTimeout(() => setStatus('Ready', ''), 1200);
  }
  function clearChat() {
    history = [];
    bodyEl.innerHTML = '<div class="ac-msg ac-msg-agent ac-md">Hi, I\'m Simon\'s digital twin, not Simon himself. Ask me about architecture, AI, career, or Simon\'s past work.</div>';
    const debugEl = document.getElementById('ac-debug');
    if (debugEl) debugEl.classList.remove('ac-debug-active');
    resetTemporalDebugPanel();
    setStatus('Ready', '');
  }

  initFluidEntry();
  initContactEntry();
  panel.setAttribute('aria-hidden', 'true');

  async function fetchHealthOnce(timeoutMs) {
    try {
      const resp = await fetch(BACKEND + '/health', { signal: AbortSignal.timeout(timeoutMs || 8000) });
      if (resp.ok) {
        const h = await resp.json();
        lastHealth = h;
        console.log('[agent-chat] healthy:', h, 'widget:', WIDGET_VERSION);
        setStatus('Ready', '');
        return h;
      }
      setStatus('OFFLINE', 'error');
    } catch {
      setStatus('OFFLINE', 'error');
      console.warn('[agent-chat] unreachable:', BACKEND);
    }
    return lastHealth;
  }

  function ensureHealth() {
    if (lastHealth) return Promise.resolve(lastHealth);
    if (!healthPromise) {
      healthPromise = fetchHealthOnce(8000).finally(() => { healthPromise = null; });
    }
    return healthPromise;
  }

  function appendVoiceTurn(userText, assistantText) {
    const u = (userText || '').trim();
    const a = (assistantText || '').trim();
    if (u) {
      appendMessage('user', escapeHtml(u));
      history.push({ role: 'user', content: u });
    }
    if (a) {
      const msgEl = appendMessage('agent', renderMarkdown(a, false));
      msgEl.classList.remove('ac-msg-streaming');
      history.push({ role: 'assistant', content: a });
    }
    if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
    scrollBottom();
  }

  function renderSourcesBar(targetDiv, sources, opts) {
    if (!targetDiv || !Array.isArray(sources) || !sources.length) return;
    const isZh = opts && opts.language === 'zh';
    const bar = document.createElement('div');
    bar.className = 'ac-sources-bar';
    const label = document.createElement('span');
    label.className = 'ac-sources-label';
    label.textContent = isZh ? '来源' : 'Sources';
    bar.appendChild(label);
    sources.forEach((s, i) => {
      const chip = document.createElement('button');
      chip.className = 'ac-source-chip ac-source-chip-' + (s.kind || 'output');
      chip.type = 'button';
      chip.textContent = String(i + 1);
      chip.title = sourceKindLabel(s.kind, isZh) + ' · ' + s.title;
      chip.setAttribute('aria-label', (isZh ? '来源 ' : 'Source ') + (i + 1) + ': ' +
        sourceKindLabel(s.kind, isZh) + ' · ' + s.title);
      chip.addEventListener('click', () => openSourcePopup(s, i + 1, isZh));
      bar.appendChild(chip);
    });
    targetDiv.appendChild(bar);
    if (opts && opts.webAnswer) {
      const note = document.createElement('div');
      note.className = 'ac-sources-note';
      note.textContent = isZh
        ? '本回答基于实时网络检索，非 Simon 本人的产出、收藏或观点。'
        : 'Based on live web search — not Simon\'s own work, collection, or view.';
      targetDiv.appendChild(note);
    } else if (opts && opts.lowConfidence) {
      const note = document.createElement('div');
      note.className = 'ac-sources-note';
      note.textContent = isZh
        ? '检索置信度较低，以上来源仅供参考。'
        : 'Low retrieval confidence — sources shown for reference only.';
      targetDiv.appendChild(note);
    }
  }

  /**
   * Decoupled background voice query: runs /chat SSE without blocking foreground UI/isStreaming,
   * and commits the finished user+assistant pair cleanly into the panel & history on completion.
   */
  async function runBgVoiceQuery(query, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const externalSignal = opts.signal || null;
    const queryLanguage = (typeof opts.language === 'string' && opts.language) ? opts.language : 'auto';
    const historySnapshot = history.slice(-MAX_HISTORY);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120000);
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    let fullText = '';
    let selectedSources = [];
    let lowConfidence = false;
    let webAnswer = false;
    try {
      const resp = await fetch(BACKEND + '/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({
          query,
          history: historySnapshot,
          model: 'default',
          language: queryLanguage,
          mode: 'voice',
        }, opts.routeHint ? { route_hint: opts.routeHint } : {})),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
      if (!resp.ok) throw new Error('Server responded ' + resp.status);
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      function handleBlock(block) {
        let currentEvent = '';
        const dataLines = [];
        for (const rawLine of block.split(/\r?\n/)) {
          const line = rawLine.trimEnd();
          if (line.startsWith('event:')) currentEvent = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
        }
        if (!dataLines.length) return;
        let data = null;
        try { data = JSON.parse(dataLines.join('\n')); } catch { return; }
        if (currentEvent === 'chunk' && data && data.content) {
          fullText += data.content;
          if (typeof opts.onChunk === 'function') {
            opts.onChunk(data.content, queryLanguage);
          }
        } else if (currentEvent === 'rollback') {
          fullText = '';
          if (typeof opts.onRollback === 'function') {
            opts.onRollback();
          }
        } else if (currentEvent === 'evidence_selected' && data && Array.isArray(data.sources)) {
          selectedSources = data.sources.filter((s) => s && s.title);
          lowConfidence = data.low_confidence === true;
          webAnswer = data.web_answer === true;
          if (typeof opts.onSources === 'function') {
            opts.onSources(selectedSources, { language: queryLanguage, lowConfidence, webAnswer });
          }
        }
      }
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() || '';
        blocks.forEach(handleBlock);
      }
      buffer += decoder.decode();
      if (buffer.trim()) handleBlock(buffer);
      if (externalSignal && externalSignal.aborted) {
        if (typeof opts.onError === 'function') opts.onError(new Error('aborted'), { cancelled: true });
        return;
      }
      const trimmedText = fullText.trim();
      if (trimmedText) {
        const displayUser = (opts.displayQuery || query).trim();
        appendMessage('user', escapeHtml(displayUser));
        history.push({ role: 'user', content: displayUser });
        const msgEl = appendMessage('agent', renderMarkdown(trimmedText, false));
        msgEl.classList.remove('ac-msg-streaming');
        renderSourcesBar(msgEl, selectedSources, {
          language: queryLanguage,
          lowConfidence,
          webAnswer,
        });
        history.push({ role: 'assistant', content: trimmedText });
        if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
        scrollBottom();
      }
      if (typeof opts.onComplete === 'function') {
        opts.onComplete(trimmedText, {
          language: queryLanguage,
          sources: selectedSources,
          lowConfidence,
          webAnswer,
        });
      }
    } catch (err) {
      clearTimeout(timeoutId);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
      const cancelled = !!(externalSignal && externalSignal.aborted);
      if (typeof opts.onError === 'function') opts.onError(err, { cancelled });
    }
  }

  window.__SimonChatBridge = Object.freeze({
    getBackend: () => BACKEND,
    getHealth: () => lastHealth,
    ensureHealth,
    getPanel: () => panel,
    getVoiceToggleBtn: () => voiceToggleBtn,
    getVoiceInputBtn: () => voiceInputBtn,
    getHistory: () => history.slice(-6),
    isOpen: () => isOpen,
    isStreaming: () => isStreaming,
    openPanel,
    closePanel,
    setStatus,
    openSourcePopup,
    appendVoiceTurn,
    runBgVoiceQuery,
    sendVoiceQuery: (query, opts) => sendMessage(query, Object.assign({}, opts, { mode: 'voice' })),
  });

  window.SimonChat = Object.freeze({
    open: function (options) {
      openPanel(options);
    },
    close: closePanel,
    isOpen: function () {
      return isOpen;
    },
  });

  window.addEventListener('knowledge-constellation:select', function (event) {
    const node = event.detail && event.detail.node;
    if (!node) return;
    openPanel({
      initialQuery: node.query,
      source: 'knowledge_constellation',
      nodeId: node.id,
    });
  });

  const constellationFallback = document.getElementById('constellation-fallback');
  if (constellationFallback) {
    constellationFallback.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      openPanel();
    });
  }

  if (finePointerMq.matches) {
    document.addEventListener('mousemove', function (e) {
      updateFluidZone(e.clientX, e.clientY);
    }, { passive: true });

    document.addEventListener('click', function (e) {
      if (isOpen || !inFluidZone) return;
      if (e.target.closest('.ac-drawer, .ac-scrim, nav, .ac-strip, .ac-edge-dock, .ac-hero-dock, .ac-mobile-strip, #knowledge-constellation-controls, #tweaks-panel, #blog-modal, #blog-reader')) return;
      if (!pointInFluid(e.clientX, e.clientY)) return;
      e.preventDefault();
      openFromFluidField(e.clientX, e.clientY);
    });
  }

  function openVoiceDirect(e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    hideTapHint();
    window.dispatchEvent(new CustomEvent('simon-chat:open-voice'));
  }

  stripBtn.addEventListener('click', openVoiceDirect);
  const edgeTrigger = edgeDock.querySelector('.ac-edge-trigger');
  const edgeVoiceBtn = edgeDock.querySelector('.ac-edge-voice');
  const edgeChatBtn = edgeDock.querySelector('.ac-edge-chat');
  if (edgeTrigger) edgeTrigger.addEventListener('click', openVoiceDirect);
  if (edgeVoiceBtn) edgeVoiceBtn.addEventListener('click', openVoiceDirect);
  if (edgeChatBtn) edgeChatBtn.addEventListener('click', function (e) { e.stopPropagation(); openPanel(); });

  const mobileVoiceBtn = mobileStrip.querySelector('.ac-mobile-voice');
  const mobileChatBtn = mobileStrip.querySelector('.ac-mobile-chat');
  if (mobileVoiceBtn) mobileVoiceBtn.addEventListener('click', openVoiceDirect);
  if (mobileChatBtn) mobileChatBtn.addEventListener('click', function (e) { e.stopPropagation(); openPanel(); });
  scrim.addEventListener('click', closePanel);
  closeBtn.addEventListener('click', closePanel);
  saveBtn.addEventListener('click', saveChatMarkdown);
  clearBtn.addEventListener('click', clearChat);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpen) closePanel();
  });

  inputEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const t = inputEl.value.trim();
      if (t && !isStreaming) { inputEl.value = ''; inputEl.style.height = 'auto'; sendMessage(t); }
    }
  });

  inputEl.addEventListener('input', fitInputHeight);

  sendBtn.addEventListener('click', function () {
    const t = inputEl.value.trim();
    if (t && !isStreaming) { inputEl.value = ''; inputEl.style.height = 'auto'; sendMessage(t); }
  });

  // ─── Health check ─────────────────────────────────────────

  ensureHealth();

})();

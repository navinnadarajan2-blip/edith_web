"use strict";

/*
  Built-in defaults. Edith uses these when commands.json cannot be loaded,
  for example when index.html is opened straight from disk.
*/
const DEFAULT_CONFIG = {
  assistantName: "Edith",
  voiceLanguage: "en-IN",
  searchUrl: "https://www.google.com/search?q=",
  helpText:
    "You can say: open website youtube, go to github.com, open calculator, " +
    "time, search space news, voice, or quit.",
  sites: {
    google: "https://www.google.com",
    youtube: "https://www.youtube.com",
    gmail: "https://mail.google.com",
    github: "https://github.com",
    wikipedia: "https://www.wikipedia.org",
    facebook: "https://www.facebook.com",
    instagram: "https://www.instagram.com",
    twitter: "https://x.com",
    linkedin: "https://www.linkedin.com",
    "whatsapp web": "https://web.whatsapp.com",
    netflix: "https://www.netflix.com",
    amazon: "https://www.amazon.in",
    flipkart: "https://www.flipkart.com",
    "stack overflow": "https://stackoverflow.com",
    claude: "https://claude.ai"
  },
  apps: {
    calculator: "calculator:",
    paint: "ms-paint:",
    settings: "ms-settings:",
    camera: "microsoft.windows.camera:",
    clock: "ms-clock:",
    "snipping tool": "ms-screenclip:",
    "microsoft store": "ms-windows-store:"
  }
};

// Matches things like youtube.com, www.example.org/path, site.in:8080
const DOMAIN_PATTERN = /^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/;
const BLOCKED_SCHEMES = ["javascript:", "data:", "file:", "vbscript:", "blob:"];

const EXIT_PHRASES = new Set(["quit", "exit", "goodbye", "stop edith"]);
const STOP_VOICE_PHRASES = new Set(["stop voice", "voice stop", "stop listening"]);
const WEBSITE_PREFIXES = ["open website ", "open site ", "go to ", "visit ", "browse "];

const logEl = document.getElementById("log");
const formEl = document.getElementById("command-form");
const inputEl = document.getElementById("command-input");
const micButton = document.getElementById("mic-button");
const muteButton = document.getElementById("mute-button");
const statusEl = document.getElementById("status");
const titleEl = document.getElementById("title");

const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
const SpeechRecognitionImpl =
  window.SpeechRecognition || window.webkitSpeechRecognition || null;

let config = buildConfig({});
let muted = false;
let voiceMode = false;
let recognition = null;
let recognizing = false;
let speaking = false;
let pendingUtterances = 0;

/* ---------- Configuration ---------- */

function normalizeKeys(table) {
  return Object.fromEntries(
    Object.entries(table).map(([key, value]) => [key.trim().toLowerCase(), value])
  );
}

function buildConfig(loaded) {
  return {
    assistantName: loaded.assistantName || DEFAULT_CONFIG.assistantName,
    voiceLanguage: loaded.voiceLanguage || DEFAULT_CONFIG.voiceLanguage,
    searchUrl: loaded.searchUrl || DEFAULT_CONFIG.searchUrl,
    helpText: loaded.helpText || DEFAULT_CONFIG.helpText,
    sites: normalizeKeys(loaded.sites || DEFAULT_CONFIG.sites),
    apps: normalizeKeys(loaded.apps || DEFAULT_CONFIG.apps)
  };
}

async function loadConfig() {
  try {
    const response = await fetch("commands.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }
    return { data: await response.json(), fromFile: true };
  } catch (error) {
    return { data: {}, fromFile: false };
  }
}

/* ---------- Chat log, status and speech output ---------- */

function addMessage(sender, text) {
  const row = document.createElement("div");
  row.className = "message " + sender;

  const label = document.createElement("span");
  label.className = "sender";
  label.textContent = sender === "edith" ? config.assistantName : "You";

  const body = document.createElement("span");
  body.textContent = text;

  row.append(label, body);
  logEl.appendChild(row);
  logEl.scrollTop = logEl.scrollHeight;
}

function setStatus(text) {
  statusEl.textContent = text;
}

/** Show a reply and speak it when text-to-speech is available. */
function say(message) {
  addMessage("edith", message);

  if (!synth || muted) {
    return;
  }

  try {
    if (voiceMode) {
      // Stop listening while Edith talks so she doesn't hear herself.
      speaking = true;
      setStatus("Speaking…");
      pauseRecognition();
    }

    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = config.voiceLanguage;
    utterance.onend = utterance.onerror = onUtteranceDone;
    pendingUtterances += 1;
    synth.speak(utterance);
  } catch (error) {
    // Edith can still work if speech output is unavailable.
    speaking = false;
  }
}

function onUtteranceDone() {
  pendingUtterances = Math.max(0, pendingUtterances - 1);

  if (pendingUtterances === 0) {
    speaking = false;
    if (voiceMode) {
      startRecognition();
    }
  }
}

/* ---------- Websites and apps ---------- */

/** Turn typed or spoken text into a safe http(s) URL, or return null. */
function normalizeUrl(target) {
  // Voice recognition may hear "youtube dot com".
  const text = String(target).trim().replace(/\s+dot\s+/gi, ".");

  if (!text) {
    return null;
  }

  if (text.includes("://")) {
    try {
      const parsed = new URL(text);
      // Only allow web links, never file:// or other schemes.
      if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.host) {
        return text;
      }
    } catch (error) {
      // Not a valid URL.
    }
    return null;
  }

  if (DOMAIN_PATTERN.test(text)) {
    return "https://" + text;
  }

  return null;
}

/** Return a URL for a known site name or a web address. */
function resolveWebsite(target) {
  const name = target.trim().toLowerCase();

  if (Object.prototype.hasOwnProperty.call(config.sites, name)) {
    return normalizeUrl(config.sites[name]);
  }

  return normalizeUrl(target);
}

/** Open a URL in a new tab. Returns false if the browser blocked it. */
function openInNewTab(url) {
  const tab = window.open(url, "_blank");

  if (!tab) {
    return false;
  }

  try {
    tab.opener = null;
  } catch (error) {
    // Some browsers don't allow this; the tab still opened.
  }
  return true;
}

function openWebsite(target) {
  const text = target.trim();

  if (!text) {
    say("Please include a website, for example: open website youtube.");
    return;
  }

  const url = resolveWebsite(text);

  if (url === null) {
    say(
      "I don’t recognize " + text + " as a website. Try an address like " +
      "youtube.com, or say: search " + text + "."
    );
    return;
  }

  if (openInNewTab(url)) {
    say("Opening " + new URL(url).host + ".");
  } else {
    say("Your browser blocked the new tab. Allow pop-ups for this page and try again.");
  }
}

function searchWeb(query) {
  const text = query.trim();

  if (!text) {
    say("Please add search words, for example: search weather today.");
    return;
  }

  const encoded = encodeURIComponent(text).replace(/%20/g, "+");
  const url = normalizeUrl(config.searchUrl + encoded);

  if (url === null) {
    say("The search address in commands.json isn’t a valid web link.");
    return;
  }

  if (openInNewTab(url)) {
    say("Searching the web for " + text + ".");
  } else {
    say("Your browser blocked the new tab. Allow pop-ups for this page and try again.");
  }
}

function isSafeAppLink(link) {
  const lowered = String(link).trim().toLowerCase();
  return (
    /^[a-z][a-z0-9+.-]*:/.test(lowered) &&
    !BLOCKED_SCHEMES.some((scheme) => lowered.startsWith(scheme))
  );
}

function launchAppLink(link) {
  const anchor = document.createElement("a");
  anchor.href = link;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/** Open a Windows app through its link, e.g. calculator: or ms-paint: */
function openApp(appName) {
  const requested = appName.trim().toLowerCase();

  if (!requested) {
    say("Please include an app name, for example: open calculator.");
    return;
  }

  const names = Object.keys(config.apps);
  let matches = names.filter((name) => name === requested);

  if (matches.length === 0) {
    matches = names.filter((name) => name.includes(requested));
  }

  if (matches.length === 1) {
    const link = config.apps[matches[0]];

    if (!isSafeAppLink(link)) {
      say("That app’s link in commands.json isn’t allowed.");
      return;
    }

    launchAppLink(link);
    say("Opening " + matches[0] + ". Your browser may ask for permission first.");
  } else if (matches.length > 1) {
    say("Several apps matched. Try a more specific name: " +
      matches.sort().slice(0, 8).join(", ") + ".");
  } else {
    say("I don’t know an app called " + appName.trim() + ". Apps I can open: " +
      names.sort().join(", ") + ".");
  }
}

/* ---------- Command handling ---------- */

/**
  If text starts with one of the prefixes, return what follows it.
  A bare command such as "open" gives an empty string, not null.
*/
function stripPrefix(text, prefixes) {
  const lowered = text.toLowerCase() + " ";

  for (const prefix of prefixes) {
    if (lowered.startsWith(prefix)) {
      return text.slice(prefix.length);
    }
  }

  return null;
}

function handleCommand(command) {
  // Voice recognition sometimes adds trailing punctuation.
  const text = command.trim().replace(/[.!?,]+$/, "");
  const lowered = text.toLowerCase();

  if (!text) {
    return;
  }

  if (EXIT_PHRASES.has(lowered)) {
    stopVoice(false);
    say("Goodbye.");
    return;
  }

  if (lowered === "help" || lowered === "commands") {
    say(config.helpText);
    return;
  }

  if (lowered === "time" || lowered === "what time is it") {
    const now = new Date().toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    });
    say("The time is " + now + ".");
    return;
  }

  if (lowered === "voice") {
    startVoice();
    return;
  }

  if (STOP_VOICE_PHRASES.has(lowered)) {
    stopVoice(true);
    return;
  }

  // Website commands come first so "open website ..." is not treated
  // as an app name.
  let rest = stripPrefix(text, WEBSITE_PREFIXES);
  if (rest !== null) {
    openWebsite(rest);
    return;
  }

  rest = stripPrefix(text, ["open app ", "launch "]);
  if (rest !== null) {
    openApp(rest);
    return;
  }

  rest = stripPrefix(text, ["open "]);
  if (rest !== null) {
    // "open youtube" or "open github.com" -> website,
    // "open calculator" -> app.
    if (resolveWebsite(rest)) {
      openWebsite(rest);
    } else {
      openApp(rest);
    }
    return;
  }

  rest = stripPrefix(text, ["search "]);
  if (rest !== null) {
    searchWeb(rest);
    return;
  }

  say("I didn’t understand that command. Type help to see examples.");
}

/* ---------- Voice mode ---------- */

function updateMicButton() {
  micButton.textContent = voiceMode ? "Stop voice" : "Start voice";
  micButton.classList.toggle("active", voiceMode);
}

function createRecognition() {
  const instance = new SpeechRecognitionImpl();
  instance.lang = config.voiceLanguage;
  instance.continuous = true;
  instance.interimResults = false;
  instance.maxAlternatives = 1;

  instance.onstart = () => {
    recognizing = true;
    setStatus("Listening…");
  };

  instance.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      if (!event.results[i].isFinal) {
        continue;
      }

      const heard = event.results[i][0].transcript.trim();
      if (heard) {
        addMessage("you", heard);
        handleCommand(heard);
      }
    }
  };

  instance.onerror = (event) => {
    const fatal = {
      "not-allowed":
        "I couldn’t access a microphone. Check your browser’s microphone " +
        "permission for this page.",
      "service-not-allowed":
        "I couldn’t access a microphone. Check your browser’s microphone " +
        "permission for this page.",
      "audio-capture":
        "I couldn’t find a microphone. Check your Windows microphone settings.",
      network:
        "Speech recognition is unavailable right now. Returning to typing mode.",
      "language-not-supported":
        "Your browser doesn’t support that voice language. Returning to typing mode."
    };

    if (Object.prototype.hasOwnProperty.call(fatal, event.error)) {
      stopVoice(false);
      say(fatal[event.error]);
    }
    // Other errors, such as "no-speech", just end this listening round.
  };

  instance.onend = () => {
    recognizing = false;

    // Browsers end a session after a quiet moment; keep listening.
    if (voiceMode && !speaking) {
      startRecognition();
    }
  };

  return instance;
}

function startRecognition() {
  if (!recognition || recognizing) {
    return;
  }

  try {
    recognition.start();
  } catch (error) {
    // Already started.
  }
}

function pauseRecognition() {
  if (!recognition || !recognizing) {
    return;
  }

  try {
    recognition.stop();
  } catch (error) {
    // Already stopped.
  }
}

function startVoice() {
  if (!SpeechRecognitionImpl) {
    say("Voice input isn’t supported in this browser. Try Google Chrome or Microsoft Edge.");
    return;
  }

  if (voiceMode) {
    say("Voice mode is already on.");
    return;
  }

  if (!recognition) {
    recognition = createRecognition();
  }

  voiceMode = true;
  updateMicButton();

  say(
    "Voice mode is on. Your browser sends each phrase to its speech " +
    "service for transcription. Say stop voice to return to typing."
  );

  // If Edith is speaking, listening starts when she finishes.
  if (pendingUtterances === 0) {
    startRecognition();
  }
}

function stopVoice(announce) {
  if (voiceMode) {
    voiceMode = false;
    updateMicButton();
    setStatus("Typing mode");

    if (recognition) {
      try {
        recognition.stop();
      } catch (error) {
        // Already stopped.
      }
    }
  }

  if (announce) {
    say("Voice mode is off.");
  }
}

/* ---------- Page wiring ---------- */

formEl.addEventListener("submit", (event) => {
  event.preventDefault();

  const text = inputEl.value.trim();
  if (!text) {
    return;
  }

  addMessage("you", text);
  inputEl.value = "";
  handleCommand(text);
});

micButton.addEventListener("click", () => {
  if (voiceMode) {
    stopVoice(true);
  } else {
    startVoice();
  }
});

muteButton.addEventListener("click", () => {
  muted = !muted;
  muteButton.textContent = muted ? "Unmute replies" : "Mute replies";

  if (muted && synth) {
    synth.cancel();
  }
});

if (!synth) {
  muteButton.hidden = true;
}

async function init() {
  const { data, fromFile } = await loadConfig();
  config = buildConfig(data);

  document.title = config.assistantName + " Assistant";
  titleEl.textContent = config.assistantName;

  addMessage(
    "edith",
    config.assistantName + " is ready. Type help for commands, or type voice to speak."
  );

  if (!fromFile) {
    addMessage(
      "edith",
      "I couldn’t load commands.json, so I’m using my built-in list. To use " +
      "your own edits, run this folder with a local server (see README.txt)."
    );
  }

  inputEl.focus();
}

init();

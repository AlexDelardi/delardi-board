// Delardi UI kit: the list of tools. No dependencies. Inlined after hub.js and before tools.js.
// The database's tool table is the master: the sign-in service returns it as `registry`, and hub.js stores it with the
// session. The built-in copy below (ui/registry.json, put in by ui/inline_registry.py) is used when the session has none
// (a session from before the registry existed, or no session at all).
const KIT_REGISTRY_BUILTIN = /*__KIT_REGISTRY__*/[];

// The stored list comes from the browser's storage, so it is not trusted: an id (and an alias) is used in addresses, so
// only ^[a-z]{2,20}$ is accepted; anything else is dropped, and a list with nothing left counts as none.
const KIT_TOOL_ID = /^[a-z]{2,20}$/;
function kitRegistryStored() {
  try {
    const s = JSON.parse(localStorage.getItem('delardi_session') || 'null');
    const list = s && s.registry;
    if (Array.isArray(list)) {
      const ok = [];
      for (const t of list) {
        if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !KIT_TOOL_ID.test(t.id)) continue;
        const aliases = Array.isArray(t.aliases) ? t.aliases.filter(a => typeof a === 'string' && KIT_TOOL_ID.test(a)) : [];
        ok.push(Object.assign({}, t, { aliases: aliases }));
      }
      if (ok.length) return ok;
    }
  } catch (e) { /* no storage, or not JSON: the built-in copy */ }
  return null;
}

// The tools, in order: the list stored with the session when it is a non-empty array, else the built-in copy.
function kitTools() { return kitRegistryStored() || KIT_REGISTRY_BUILTIN; }

// The entry whose id or alias is `label`, or null.
function kitTool(label) {
  if (typeof label !== 'string' || !label) return null;
  for (const t of kitTools()) {
    if (t.id === label || (Array.isArray(t.aliases) && t.aliases.indexOf(label) >= 0)) return t;
  }
  return null;
}

// The tool's name in 'en' or 'ru' (the short one unless `full`); the label itself when the tool is unknown. A name that is
// not a text is passed over: the other language, then the other kind of name, then the label.
function kitToolName(label, lang, full) {
  const t = kitTool(label);
  if (!t) return label;
  const l = lang === 'ru' ? 'ru' : 'en', o = l === 'ru' ? 'en' : 'ru';
  const first = (full ? t.name : t.short), second = (full ? t.short : t.name);
  for (const n of [first, second]) {
    if (!n || typeof n !== 'object') continue;
    for (const k of [l, o]) if (typeof n[k] === 'string' && n[k]) return n[k];
  }
  return label;
}

// Where the tool lives: base + id + '/' + rest; null when the tool is unknown or its id is not well formed.
function kitToolHref(label, rest, base) {
  const t = kitTool(label);
  if (!t || !KIT_TOOL_ID.test(t.id)) return null;
  return (base === undefined || base === null ? '../' : base) + t.id + '/' + (rest || '');
}

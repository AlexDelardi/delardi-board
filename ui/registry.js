// Delardi UI kit: the list of tools. No dependencies. Inlined after hub.js and before tools.js.
// The database's tool table is the master: the sign-in service returns it as `registry`, and hub.js stores it with the
// session. The built-in copy below (ui/registry.json, put in by ui/inline_registry.py) is used when the session has none
// (a session from before the registry existed, or no session at all).
const KIT_REGISTRY_BUILTIN = /*__KIT_REGISTRY__*/[];

function kitRegistryStored() {
  try {
    const s = JSON.parse(localStorage.getItem('delardi_session') || 'null');
    const list = s && s.registry;
    if (Array.isArray(list) && list.length) {
      const ok = list.filter(t => t && typeof t === 'object' && typeof t.id === 'string' && t.id);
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

// The tool's name in 'en' or 'ru' (the short one unless `full`); the label itself when the tool is unknown.
function kitToolName(label, lang, full) {
  const t = kitTool(label);
  if (!t) return label;
  const n = (full ? t.name : t.short) || {};
  return n[lang === 'ru' ? 'ru' : 'en'] || n.en || label;
}

// Where the tool lives: base + id + '/' + rest; null when the tool is unknown.
function kitToolHref(label, rest, base) {
  const t = kitTool(label);
  if (!t) return null;
  return (base === undefined || base === null ? '../' : base) + t.id + '/' + (rest || '');
}

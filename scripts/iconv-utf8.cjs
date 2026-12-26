// Dorek ne reçoit que de l'UTF-8 : on évite d'embarquer 500 Ko de tables d'anciens encodages dans le paquet en ligne.
module.exports = { encodingExists: e => /^utf-?8$/i.test(e), decode: b => b.toString('utf8'), getDecoder: () => { const d = new TextDecoder(); return { write: b => d.decode(b, { stream: true }), end: () => d.decode() }; } };

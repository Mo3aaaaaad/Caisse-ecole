// EPC069-12 v3.1, §2.2. La caisse ne collecte pas de BIC.
const EPC = (() => {
  // Structure nationale après le code pays et la clé internationale.
  const formats = {
    AT: /\d{16}/, BE: /\d{12}/, BG: /[A-Z]{4}\d{6}[A-Z0-9]{8}/,
    HR: /\d{17}/, CY: /\d{8}[A-Z0-9]{16}/, CZ: /\d{20}/, DK: /\d{14}/,
    EE: /\d{16}/, FI: /\d{14}/, FR: /\d{10}[A-Z0-9]{11}\d{2}/,
    DE: /\d{18}/, GR: /\d{7}[A-Z0-9]{16}/, HU: /\d{24}/,
    IS: /\d{22}/, IE: /[A-Z]{4}\d{14}/, IT: /[A-Z]\d{10}[A-Z0-9]{12}/,
    LV: /[A-Z]{4}[A-Z0-9]{13}/, LI: /\d{5}[A-Z0-9]{12}/, LT: /\d{16}/,
    LU: /\d{3}[A-Z0-9]{13}/, MT: /[A-Z]{4}\d{5}[A-Z0-9]{18}/,
    NL: /[A-Z]{4}\d{10}/, NO: /\d{11}/, PL: /\d{24}/, PT: /\d{21}/,
    RO: /[A-Z]{4}[A-Z0-9]{16}/, SK: /\d{20}/, SI: /\d{15}/,
    ES: /\d{20}/, SE: /\d{20}/
  };

  function validate({iban, beneficiary}) {
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) ||
        +iban.slice(2,4) < 2 || +iban.slice(2,4) > 98) throw Error('IBAN invalide.');
    let mod = 0;
    for (const char of iban.slice(4) + iban.slice(0,4)) {
      const n = parseInt(char, 36);
      mod = (mod * (n < 10 ? 10 : 100) + n) % 97;
    }
    const country = iban.slice(0,2);
    const format = formats[country];
    if (mod !== 1 || (format && iban.slice(4).match(format)?.[0] !== iban.slice(4)))
      throw Error('IBAN invalide. Vérifiez le format et la clé.');
    if (!format) throw Error('QR sans BIC réservé aux IBAN de l’EEE.');
    if (country === 'BE' && (Number(iban.slice(4,14)) % 97 || 97) !== Number(iban.slice(14)))
      throw Error('Clé du compte belge invalide.');
    if (!beneficiary.trim() || Array.from(beneficiary).length > 70 ||
        /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\uD800-\uDFFF]/u.test(beneficiary))
      throw Error('Bénéficiaire invalide (1 à 70 caractères sur une ligne).');
  }

  function payload(account, cents) {
    validate(account);
    if (!Number.isSafeInteger(cents) || cents < 1 || cents > 99999999999)
      throw Error('Montant hors limites EPC.');
    const amount = 'EUR' + Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2,'0');
    // BIC vide en ligne 5. Aucun séparateur après le dernier champ renseigné.
    const text = ['BCD','002','1','SCT','',account.beneficiary,account.iban,amount].join('\n');
    if (new TextEncoder().encode(text).length > 331) throw Error('QR trop volumineux.');
    return text;
  }

  function draw(canvas, text) {
    const qr = QRCodec.encode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    const count = qr.getModuleCount();
    if (count > 69) throw Error('Version QR supérieure à 13.');
    const scale = 8;
    const size = (count + 8) * scale;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#000';
    for (let y = 0; y < count; y++) {
      for (let x = 0; x < count; x++) {
        if (qr.isDark(y,x)) ctx.fillRect((x+4)*scale, (y+4)*scale, scale, scale);
      }
    }
    const pixels = ctx.getImageData(0,0,size,size);
    const result = QRCodec.decode(pixels.data,size,size,{inversionAttempts:'dontInvert'});
    const bytes = new TextEncoder().encode(text);
    if (result?.data !== text || result.binaryData.length !== bytes.length ||
        bytes.some((b,i) => result.binaryData[i] !== b))
      throw Error('Échec de la vérification du QR. Virement indisponible.');
  }
  return {validate, payload, draw};
})();
if(typeof module!=="undefined") module.exports=EPC;

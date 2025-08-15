const utleggContainer = document.getElementById('utleggContainer');
const leggTilUtleggBtn = document.getElementById('leggTilUtleggBtn');
const totalSumEl = document.getElementById('totalSum');
const lastNedPdfBtn = document.getElementById('lastNedPdfBtn');

function updateTotal() {
  let sum = 0;
  utleggContainer.querySelectorAll('.utleggItem input[name=\"belop\"]').forEach(inp => {
    sum += parseFloat(inp.value) || 0;
  });
  totalSumEl.textContent = sum.toFixed(2);
}

function makeUtleggItem() {
  const wrap = document.createElement('div');
  wrap.className = 'utleggItem';
  wrap.innerHTML = `
    <div class="row">
      <label>Formål</label>
      <input type="text" name="formal" required placeholder="F.eks. bussbilletter"/>
    </div>
    <div class="row cols-2">
      <div>
        <label>Beløp (kr)</label>
        <input type="number" name="belop" min="0" step="0.01" required placeholder="0,00"/>
      </div>
      <div>
        <label>Kvitteringsbilde</label>
        <input type="file" name="bilde" accept="image/*" capture="environment" required/>
      </div>
    </div>
    <div class="actions">
      <button type="button" class="removeBtn">Slett dette utlegget</button>
    </div>
  `;
  wrap.querySelector('input[name="belop"]').addEventListener('input', updateTotal);
  wrap.querySelector('.removeBtn').addEventListener('click', () => { wrap.remove(); updateTotal(); });
  return wrap;
}

function ensureAtLeastOneItem() {
  if (!utleggContainer.querySelector('.utleggItem')) {
    utleggContainer.appendChild(makeUtleggItem());
  }
}

leggTilUtleggBtn.addEventListener('click', () => {
  utleggContainer.appendChild(makeUtleggItem());
});
ensureAtLeastOneItem();
updateTotal();

// Signatur (mus + touch)
const canvas = document.getElementById('signatureCanvas');
const ctx = canvas.getContext('2d');
ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.strokeStyle = '#000';
let drawing = false;
function getPoint(e) {
  const rect = canvas.getBoundingClientRect();
  if (e.touches && e.touches[0]) return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}
function startDraw(e) { e.preventDefault(); drawing = true; const p = getPoint(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); }
function moveDraw(e) { if (!drawing) return; e.preventDefault(); const p = getPoint(e); ctx.lineTo(p.x, p.y); ctx.stroke(); }
function endDraw(e) { if (!drawing) return; e.preventDefault(); drawing = false; }
canvas.addEventListener('mousedown', startDraw);
canvas.addEventListener('mousemove', moveDraw);
canvas.addEventListener('mouseup', endDraw);
canvas.addEventListener('mouseleave', endDraw);
canvas.addEventListener('touchstart', startDraw, { passive: false });
canvas.addEventListener('touchmove', moveDraw, { passive: false });
canvas.addEventListener('touchend', endDraw, { passive: false });
canvas.addEventListener('touchcancel', endDraw, { passive: false });
document.getElementById('clearSignature').addEventListener('click', () => ctx.clearRect(0, 0, canvas.width, canvas.height));

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function addScaledImageToPDF(doc, dataUrl, x, y, maxW, maxH) {
  return new Promise((resolve, reject) => {
    if (!dataUrl) return resolve(null);
    const img = new Image();
    img.onload = () => {
      const w = img.width, h = img.height;
      const scale = Math.min(maxW / w, maxH / h);
      const drawW = Math.max(1, w * scale);
      const drawH = Math.max(1, h * scale);
      try { doc.addImage(dataUrl, 'JPEG', x, y, drawW, drawH); resolve({ w: drawW, h: drawH }); }
      catch (err) { reject(err); }
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

async function generatePDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF(); // A4 mm

  // Logo (best effort)
  try {
    const resp = await fetch('nidaros-logo.png');
    if (resp.ok) {
      const blob = await resp.blob();
      const reader = new FileReader();
      const logoData = await new Promise((res, rej) => { reader.onload = () => res(reader.result); reader.onerror = rej; reader.readAsDataURL(blob); });
      doc.addImage(logoData, 'PNG', 10, 10, 40, 40);
    }
  } catch {}

  // Tittel og personopplysninger
  let y = 60;
  doc.setFontSize(18);
  doc.text('Utleggsskjema - Nidaros Hockey', 60, 22);
  doc.setFontSize(12);
  const fields = [
    ['Navn', document.getElementById('navn').value],
    ['Fødselsdato', document.getElementById('fodsel').value],
    ['Personnummer', document.getElementById('personnummer').value],
    ['Adresse', document.getElementById('adresse').value],
    ['Telefon', document.getElementById('telefon').value],
    ['Kontonummer', document.getElementById('kontonummer').value],
  ];
  fields.forEach(([label, val]) => { doc.text(`${label}: ${val}`, 10, y); y += 7; });

  // Total
  updateTotal();
  doc.text(`Total: ${totalSumEl.textContent} kr`, 10, y); y += 10;

  // Utlegg: én side per post
  const items = [...utleggContainer.querySelectorAll('.utleggItem')];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const formal = item.querySelector('input[name="formal"]').value;
    const belop = item.querySelector('input[name="belop"]').value;
    const file = item.querySelector('input[name="bilde"]').files[0];

    doc.addPage();
    let uy = 20;
    doc.setFontSize(14); doc.text(`Utlegg ${i + 1}`, 10, uy); uy += 10;
    doc.setFontSize(12);
    doc.text(`Formål: ${formal}`, 10, uy); uy += 7;
    doc.text(`Beløp: ${belop} kr`, 10, uy); uy += 10;

    if (file) {
      const dataUrl = await readFileAsDataURL(file);
      await addScaledImageToPDF(doc, dataUrl, 10, uy, 180, 160);
    }
  }

  // Signaturside
  doc.addPage();
  doc.setFontSize(16);
  doc.text('Signatur', 10, 20);
  const signData = canvas.toDataURL('image/png');
  try { doc.addImage(signData, 'PNG', 10, 30, 100, 40); } catch {}

  // Info nederst
  doc.setFontSize(11);
  doc.text('Dokumentet må sendes til leder@nidaroshockey.no', 10, 290);

  doc.save('utlegg.pdf');
}

lastNedPdfBtn.addEventListener('click', async () => {
  const requiredIds = ['navn','fodsel','personnummer','adresse','telefon','kontonummer'];
  for (const id of requiredIds) {
    const el = document.getElementById(id);
    if (!el.value) { el.focus(); alert('Vennligst fyll ut alle feltene før du lager PDF.'); return; }
  }
  if (!utleggContainer.querySelector('.utleggItem')) { alert('Legg til minst ett utlegg.'); return; }
  await generatePDF();
});

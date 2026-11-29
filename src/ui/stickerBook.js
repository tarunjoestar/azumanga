import { TRIGGERS, TRIGGER_ORDER } from '../engine/triggerEngine.js';

/**
 * Manages the collapsible "Dreamscape Sticker Book" 4-panel manga checklist
 * and VHS Polaroid Snapshot viewer + PNG download.
 */
export class StickerBookUI {
  constructor({
    toggleBtn,
    countBadge,
    panelEl,
    checklistEl,
    modalEl,
    modalImg,
    modalTitle,
    modalCaption,
    modalDownloadBtn,
    modalCloseBtn,
    onSelectSound,
  }) {
    this.toggleBtn = toggleBtn;
    this.countBadge = countBadge;
    this.panelEl = panelEl;
    this.checklistEl = checklistEl;
    this.modalEl = modalEl;
    this.modalImg = modalImg;
    this.modalTitle = modalTitle;
    this.modalCaption = modalCaption;
    this.modalDownloadBtn = modalDownloadBtn;
    this.modalCloseBtn = modalCloseBtn;
    this.onSelectSound = onSelectSound;

    this.snapshots = new Map(); // triggerId -> { dataUrl, filename, caption }
    this.currentModalSnapshot = null;

    this.toggleBtn.addEventListener('click', () => {
      this.onSelectSound?.();
      this.panelEl.classList.toggle('hidden');
    });

    this.modalCloseBtn.addEventListener('click', () => this.closeModal());
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.closeModal();
    });

    this.modalDownloadBtn.addEventListener('click', () => {
      if (!this.currentModalSnapshot) return;
      this.downloadSnapshot(this.currentModalSnapshot);
    });

    this.render();
  }

  recordUnlock(triggerId, snapshot) {
    if (!this.snapshots.has(triggerId)) {
      this.snapshots.set(triggerId, snapshot);
      this.render();
    }
  }

  openSnapshotModal(snapshot, titleOverride) {
    this.currentModalSnapshot = snapshot;
    this.modalImg.src = snapshot.dataUrl;
    const def = TRIGGERS[snapshot.triggerId];
    this.modalTitle.textContent = titleOverride || `${def?.icon || '📸'} ${def?.title || 'VHS Polaroid'}`;
    this.modalCaption.textContent = `${snapshot.timestampLabel} — "${snapshot.caption}"`;
    this.modalEl.classList.remove('hidden');
  }

  closeModal() {
    this.modalEl.classList.add('hidden');
  }

  downloadSnapshot(snapshot) {
    const link = document.createElement('a');
    link.href = snapshot.dataUrl;
    link.download = snapshot.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  render() {
    const unlockedCount = this.snapshots.size;
    this.countBadge.textContent = `${unlockedCount}/${TRIGGER_ORDER.length}`;

    this.checklistEl.innerHTML = '';
    TRIGGER_ORDER.forEach((id, idx) => {
      const def = TRIGGERS[id];
      const snap = this.snapshots.get(id);
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `manga-panel-card ${snap ? 'unlocked' : 'locked'}`;
      item.disabled = !snap;

      const thumbHtml = snap
        ? `<img src="${snap.dataUrl}" alt="${def.title}" class="manga-thumb" />`
        : `<div class="manga-thumb-placeholder"><span>${def.icon}</span><small>LOCKED</small></div>`;

      item.innerHTML = `
        <div class="manga-panel-head">
          <span class="panel-num">KOMA ${idx + 1}</span>
          <span class="panel-check">${snap ? '☑' : '☐'}</span>
        </div>
        ${thumbHtml}
        <div class="manga-panel-title">${def.icon} ${def.title}</div>
        <div class="manga-panel-hint">${snap ? 'Click to view VHS Polaroid' : def.ruleHint}</div>
      `;

      if (snap) {
        item.addEventListener('click', () => {
          this.onSelectSound?.();
          this.openSnapshotModal(snap);
        });
      }

      this.checklistEl.appendChild(item);
    });
  }
}

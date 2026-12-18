/**
 * ============================================================================
 * AI Road Safety Challenge - Frontend Logic (app.js)
 * เชื่อมต่อกับ Google Apps Script Web App API
 * ============================================================================
 */

const API_URL = 'https://script.google.com/macros/s/AKfycbxe9MHSy19EcPkebMu2MjDYZSHDC6yyb4Ce6fZ3jYfwLRkisyuPWBBaxwY81tjCsnhl/exec';

// Global State
let state = {
  submissions: [],
  leaderboard: [],
  scores: [],
  selectedTopic: 'ALL',
  submitMode: 'new', // 'new' | 'edit'
  compressedImageBase64: null,
  compressedMimeType: 'image/jpeg',
  currentJudge: null, // { judge_id, judge_name, weight }

  refreshTimer: null
};

// ============================================================================
// INITIALIZATION
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();

  // Restore Judge Session if exists
  const savedJudge = sessionStorage.getItem('ai_challenge_judge');
  if (savedJudge) {
    try {
      state.currentJudge = JSON.parse(savedJudge);
      showJudgeWorkspace();
    } catch (e) {
      sessionStorage.removeItem('ai_challenge_judge');
    }
  }

  const form = document.getElementById("submissionForm");
  form.addEventListener("invalid", e => { showSubmissionMessage(e.target.validationMessage || "กรุณาตรวจสอบข้อมูล", true); }, true);
  initAITools46();
  updatePhase();
  // Initial Data Fetch
  fetchAllData(true);

  // Setup Auto-Refresh (every 15 seconds when Gallery or Leaderboard is active)
  state.refreshTimer = setInterval(() => {
    const autoToggle = document.getElementById('autoRefreshToggle');
    const activeTab = document.querySelector('.tab-content:not(.hidden)')?.id;
    if (autoToggle && autoToggle.checked && (activeTab === 'tab-gallery' || activeTab === 'tab-leaderboard')) {
      fetchAllData(false);
    }
  }, 15000);
});

// ============================================================================
// NAVIGATION & UI HELPERS
// ============================================================================
function switchTab(tabName) {
  // Update nav buttons
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.remove('tab-active');
    btn.classList.add('text-slate-300');
  });
  const activeBtn = document.getElementById(`nav-${tabName}`);
  if (activeBtn) {
    activeBtn.classList.add('tab-active');
    activeBtn.classList.remove('text-slate-300');
  }

  // Show target section
  document.querySelectorAll('.tab-content').forEach(sec => sec.classList.add('hidden'));
  const targetSec = document.getElementById(`tab-${tabName}`);
  if (targetSec) targetSec.classList.remove('hidden');

  // Re-render relevant view
  if (tabName === 'gallery') renderGallery();
  if (tabName === 'submission' || tabName === 'submit') { updatePhase(); fetchAllData(false); }
  if (tabName === 'judging' && state.currentJudge) renderJudgingGrid();
  if (tabName === 'leaderboard') renderLeaderboard();
}

function showLoader(show, text = 'กำลังประมวลผล...') {
  const overlay = document.getElementById('loadingOverlay');
  const label = document.getElementById('loadingText');
  if (label) label.textContent = text;
  if (show) {
    overlay.classList.remove('hidden');
    overlay.classList.add('flex');
  } else {
    overlay.classList.add('hidden');
    overlay.classList.remove('flex');
  }
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  const bgClass = type === 'error' ? 'bg-red-600' : (type === 'info' ? 'bg-brand-navy' : 'bg-emerald-600');
  toast.className = `${bgClass} text-white px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 transition-all duration-300 transform translate-y-2 opacity-0`;
  toast.textContent = message;
  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  });

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

function closeModal(modalId) {
  const el = document.getElementById(modalId);
  if (modalId === 'adminModal') { aiStop=true; document.getElementById('privateRanking').replaceChildren(); document.getElementById('grandOutput48').replaceChildren(); }
  if (el) {
    el.classList.add('hidden');
    el.classList.remove('flex');
  }
}

function closeModalOnBackdrop(event, modalId) {
  if (event.target.id === modalId) {
    closeModal(modalId);
  }
}

// ============================================================================
// DATA FETCHING (GET)
// ============================================================================
async function fetchAllData(showSpinner = false) {
  if (showSpinner) showLoader(true, 'กำลังโหลดข้อมูลล่าสุด...');
  try {
    const res = await fetch(`${API_URL}?action=getAllData&_t=${Date.now()}`);
    const json = await res.json();

    if (json.status === 'success') {
      state.submissions = json.submissions || [];
      state.leaderboard = json.leaderboard || [];
      state.settings = json.settings || {}; state.scores=[];
      if(state.currentJudge){const r=await postV2({action:'judgeScores',token:state.currentJudge.token});if(r.status==='success'){state.scores=r.scores;state.aiEvaluations=r.evaluations||[];}else logoutJudge();} updatePhase();

      updateStats();
      buildTopicPills();
      renderGallery();
      renderLeaderboard();
      if (state.currentJudge) renderJudgingGrid();

      const nowStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const lastUpEl = document.getElementById('lastUpdatedText');
      if (lastUpEl) lastUpEl.textContent = `อัปเดตเมื่อ ${nowStr}`;
    } else {
      if (showSpinner) showToast(json.message || 'ไม่สามารถดึงข้อมูลได้', 'error');
    }
  } catch (err) {
    console.error('Fetch error:', err);
    if (showSpinner) showToast('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์', 'error');
  } finally {
    if (showSpinner) showLoader(false);
  }
}

// ============================================================================
// TAB 1: LIVE GALLERY LOGIC
// ============================================================================
function updateStats() {
  document.getElementById('statTotalSubmissions').textContent = state.submissions.length;

  const uniqueTopics = new Set(state.submissions.map(s => s.topic).filter(Boolean));
  document.getElementById('statTotalTopics').textContent = uniqueTopics.size;


}

function buildTopicPills() {
  const container = document.getElementById('topicFilterContainer');
  if (!container) return;

  const topics = ['ALL', ...new Set(state.submissions.map(s => s.topic).filter(Boolean))];
  container.innerHTML = topics.map(topic => {
    const isActive = state.selectedTopic === topic;
    const label = topic === 'ALL' ? 'ทั้งหมด' : topic;
    const cls = isActive
      ? 'bg-brand-navy text-white'
      : 'bg-slate-100 text-slate-600 hover:bg-slate-200';
    return `<button onclick="setTopicFilter('${escapeHtml(topic)}')" class="${cls} px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition">${escapeHtml(label)}</button>`;
  }).join('');
}

function setTopicFilter(topic) {
  state.selectedTopic = topic;
  galleryPage = 0;
  buildTopicPills();
  renderGallery();
}

let galleryPage = 0;
let galleryTimer = null;
function gallerySettingsChanged() {
  galleryPage = 0;
  clearInterval(galleryTimer);
  renderGallery();
  galleryTimer = setInterval(() => {
    if (document.getElementById('galleryMode').value === 'all' || document.getElementById('galleryPause').checked || document.getElementById('tab-gallery').classList.contains('hidden') || !document.getElementById('detailModal').classList.contains('hidden') || document.hidden) return;
    galleryPage++; renderGallery();
  }, Number(document.getElementById('gallerySeconds').value)*1000);
}
function galleryMove(delta) { galleryPage += delta; renderGallery(); }
function renderGallery() {
  const grid = document.getElementById('galleryGrid');
  if (!grid) return;

  const query = (document.getElementById('gallerySearch')?.value || '').trim().toLowerCase();

  const filtered = state.submissions.filter(item => {
    const matchTopic = state.selectedTopic === 'ALL' || item.topic === state.selectedTopic;
    const matchQuery = !query ||
      String(item.submission_id).toLowerCase().includes(query) ||
      String(item.full_name).toLowerCase().includes(query) ||
      String(item.caption).toLowerCase().includes(query);
    return matchTopic && matchQuery;
  });

  const mode = document.getElementById('galleryMode')?.value || 'all';
  const size = mode === 'spotlight' ? 1 : Number(document.getElementById('gallerySize')?.value || 6);
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  galleryPage = ((galleryPage % pages) + pages) % pages;
  document.getElementById('galleryPageInfo').textContent = mode === 'all' ? `${filtered.length} ผลงาน` : `หน้า ${galleryPage+1} / ${pages} · ${filtered.length} ผลงาน`;
  grid.className = mode === 'spotlight' ? 'grid grid-cols-1 gap-5 max-w-xl mx-auto w-full' : mode === 'auto' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5';
  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
        <i data-lucide="image-off" class="w-10 h-10 mx-auto mb-2 opacity-50"></i>
        <p class="text-sm">ยังไม่มีผลงานในหมวดหมู่นี้</p>
      </div>`;
    lucide.createIcons();
    return;
  }

  // Show newest first
  const reversed = mode === "all" ? [...filtered].reverse() : [...filtered].sort((a,b)=>String(a.submission_id).localeCompare(String(b.submission_id),undefined,{numeric:true})).slice(galleryPage*size,(galleryPage+1)*size);

  grid.innerHTML = reversed.map(item => `
    <div onclick="openDetailModal('${escapeHtml(item.submission_id)}')" class="group bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition overflow-hidden cursor-pointer flex flex-col">
      <div class="relative aspect-square bg-slate-900 overflow-hidden">
        <img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.caption)}" loading="lazy" class="w-full h-full object-contain group-hover:scale-105 transition duration-300" onerror="this.src='https://placehold.co/600x600/0f172a/ffffff?text=No+Image'">
        <span class="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-yellow-300 text-purple-950 text-sm font-bold shadow">
          ${escapeHtml(item.submission_id)}
        </span>
        <span class="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-white text-purple-950 text-sm font-bold shadow">
          ${escapeHtml(item.topic || '-')}
        </span>
      </div>
      <div class="p-4 flex-1 flex flex-col justify-between space-y-2">
        <p class="text-sm font-semibold text-brand-navy line-clamp-2">"${escapeHtml(item.caption || '-')}"</p>
        <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span class="truncate font-medium text-slate-700">${escapeHtml(item.full_name || '-')}</span>
          <span class="text-brand-orange font-medium shrink-0 ml-2">ดู Prompt →</span>
        </div>
      </div>
    </div>
  `).join('');

  lucide.createIcons();
}

function openDetailModal(subId) {
  const item = state.submissions.find(s => s.submission_id === subId);
  if (!item) return;

  document.getElementById('modalImg').src = item.image_url;
  document.getElementById('modalSubId').textContent = item.submission_id;
  document.getElementById('modalFullName').textContent = item.full_name;
  document.getElementById('modalTopic').textContent = `หัวข้อ: ${item.topic}`;
  document.getElementById('modalCaption').textContent = item.caption || '-';
  document.getElementById('modalPrompt').textContent = item.prompt || '-';

  const modal = document.getElementById('detailModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  lucide.createIcons();
}

function copyModalPrompt() {
  const text = document.getElementById('modalPrompt').textContent;
  navigator.clipboard.writeText(text).then(() => {
    showToast('คัดลอก Prompt เรียบร้อยแล้ว');
  });
}

// ============================================================================
// TAB 2: SUBMISSION & IMAGE COMPRESSION
// ============================================================================
function setSubmitMode(mode) {
  clearEditLookup(); state.submitMode = mode; document.getElementById('loadEntryBtn').classList.toggle('hidden',mode!=='edit'); state.compressedImageBase64=null; document.getElementById('inputImageFile').value=''; document.getElementById('imagePreviewWrapper').classList.add('hidden'); document.getElementById('uploadPlaceholder').classList.remove('hidden');
  const newBtn = document.getElementById('modeNewBtn');
  const editBtn = document.getElementById('modeEditBtn');
  const editBox = document.getElementById('editFieldsBox');
  const newPinBox = document.getElementById('newPinContainer');
  const newPinInput = document.getElementById('inputNewPin');
  const imageStar = document.getElementById('imageReqStar');
  const submitBtn = document.getElementById('submitBtn');

  document.getElementById('submitSuccessCard').classList.add('hidden');

  if (mode === 'new') {
    newBtn.className = 'py-2.5 text-sm font-semibold rounded-xl bg-white text-brand-navy shadow-sm transition';
    editBtn.className = 'py-2.5 text-sm font-medium rounded-xl text-slate-500 hover:text-slate-800 transition';
    editBox.classList.add('hidden');
    newPinBox.classList.remove('hidden');
    newPinInput.required = true;
    imageStar.classList.remove('hidden');
    submitBtn.innerHTML = '<i data-lucide="send" class="w-4 h-4"></i> ส่งผลงานเข้าประกวด';
  } else {
    editBtn.className = 'py-2.5 text-sm font-semibold rounded-xl bg-white text-brand-navy shadow-sm transition';
    newBtn.className = 'py-2.5 text-sm font-medium rounded-xl text-slate-500 hover:text-slate-800 transition';
    editBox.classList.remove('hidden');
    newPinBox.classList.add('hidden');
    newPinInput.required = false;
    imageStar.classList.add('hidden');
    submitBtn.innerHTML = '<i data-lucide="save" class="w-4 h-4"></i> บันทึกการแก้ไขผลงาน';
  }
  document.getElementById("editPin").disabled = mode !== "edit";
  newPinInput.disabled = mode !== "new";
  showSubmissionMessage("");
  updatePhase();
  lucide.createIcons();
}

function handleImagePreview(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      // Compress and resize image (max 1280px) so Apps Script uploads fast
      const canvas = document.createElement('canvas');
      const MAX_SIZE = 1280;
      let width = img.width;
      let height = img.height;

      if (width > height && width > MAX_SIZE) {
        height *= MAX_SIZE / width;
        width = MAX_SIZE;
      } else if (height > MAX_SIZE) {
        width *= MAX_SIZE / height;
        height = MAX_SIZE;
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
      state.compressedImageBase64 = compressedDataUrl;
      state.compressedMimeType = 'image/jpeg';

      document.getElementById('imagePreview').src = compressedDataUrl;
      document.getElementById('uploadPlaceholder').classList.add('hidden');
      document.getElementById('imagePreviewWrapper').classList.remove('hidden');
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function handleSubmission(event) {
  event.preventDefault();
  if(state.sending)return;
  if (!submissionOpen()) { updatePhase(); return; }
  showSubmissionMessage("");

  if (state.submitMode === 'new' && !state.compressedImageBase64) {
    showSubmissionMessage('กรุณาเลือกรูปภาพผลงานก่อนกดส่ง', true); showToast('กรุณาเลือกรูปภาพผลงานก่อนกดส่ง', 'error');
    return;
  }

  if (!syncAITools46()) { showSubmissionMessage("กรุณาเลือกเครื่องมือ AI และระบุชื่อเมื่อเลือกอื่นๆ", true); return; }
  const payload = {
    action: state.submitMode === 'new' ? 'submitEntry' : 'updateEntry',
    full_name: document.getElementById('inputFullName').value.trim(),
    contact_info: document.getElementById('inputContact').value.trim(),
    topic: document.getElementById('inputTopic').value,
    caption: document.getElementById('inputCaption').value.trim(),
    prompt: document.getElementById('inputPrompt').value.trim(),
    ai_tool: document.getElementById('inputAITool').value.trim(),
    imageBase64: state.compressedImageBase64,
    mimeType: state.compressedMimeType
  };

  if (state.submitMode === 'new') {
    payload.pin = document.getElementById('inputNewPin').value.trim();
  } else {
    payload.submission_id = state.editSelected || '';
    payload.pin = document.getElementById('editPin').value.trim();
    if (!payload.submission_id || payload.pin !== state.editPhone) {
      showSubmissionMessage('กรุณาโหลดและเลือกผลงานด้วยเบอร์โทรศัพท์ก่อน', true); showToast('กรุณาโหลดและเลือกผลงานด้วยเบอร์โทรศัพท์ก่อน', 'error');
      return;
    }
  }

  state.sending=true; updatePhase(); showLoader(true, 'กำลังอัปโหลดรูปภาพและบันทึกข้อมูล...');

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();

    if (json.status === 'success') {
      showToast(json.message);
      showSubmissionMessage('บันทึกผลงานสำเร็จ');
      document.getElementById('submissionForm').reset(); clearEditLookup();
      state.compressedImageBase64 = null;
      document.getElementById('uploadPlaceholder').classList.remove('hidden');
      document.getElementById('imagePreviewWrapper').classList.add('hidden');

      document.getElementById('receiptSubId').textContent = json.submission_id;
      document.getElementById('submitSuccessCard').classList.remove('hidden');

      await fetchAllData(false);
    } else {
      showSubmissionMessage(json.message || 'บันทึกไม่สำเร็จ', true);
      showToast(json.message || 'บันทึกไม่สำเร็จ', 'error');
      await fetchAllData(false);
    }
  } catch (err) {
    console.error(err);
    showSubmissionMessage('ไม่สามารถยืนยันผลการบันทึกได้ กรุณาตรวจสอบ Live Gallery ก่อนส่งซ้ำ', true);
    showToast('ไม่สามารถยืนยันผลการบันทึกได้', 'error');
  } finally {
    state.sending=false;
    updatePhase();
    showLoader(false);
  }
}

// ============================================================================
// TAB 3: JUDGING PORTAL
// ============================================================================
async function handleJudgeLogin(event) {
  event.preventDefault();
  const pin = document.getElementById('judgePinInput').value.trim();
  if (!pin) return;

  showLoader(true, 'กำลังตรวจสอบสิทธิ์กรรมการ...');
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'judgeLogin', pin })
    });
    const json = await res.json();

    if (json.status === 'success') {
      state.currentJudge = json.judge;
      sessionStorage.setItem('ai_challenge_judge', JSON.stringify(json.judge));
      document.getElementById('judgePinInput').value = '';
      showJudgeWorkspace(); await fetchAllData(false);
      showToast(`ยินดีต้อนรับ ${json.judge.judge_name}`);
    } else {
      showToast(json.message || 'รหัส PIN ไม่ถูกต้อง', 'error');
    }
  } catch (err) {
    showToast('เชื่อมต่อระบบล้มเหลว', 'error');
  } finally {
    showLoader(false);
  }
}

function showJudgeWorkspace() {
  if (!state.currentJudge) return;
  document.getElementById('judgeLoginBox').classList.add('hidden');
  document.getElementById('judgeWorkspace').classList.remove('hidden');
  document.getElementById('judgeDisplayName').textContent = `${state.currentJudge.judge_name} (${state.currentJudge.judge_id})`;
  renderJudgingGrid();
}

function logoutJudge() {
  state.currentJudge = null;
  sessionStorage.removeItem('ai_challenge_judge');
  document.getElementById('judgeWorkspace').classList.add('hidden');
  document.getElementById('judgeLoginBox').classList.remove('hidden');
}

function renderJudgingGrid() {
  const grid = document.getElementById('judgingGrid');
  if (!grid || !state.currentJudge) return;

  const myScores = state.scores.filter(s => String(s.judge_id) === String(state.currentJudge.judge_id));
  const myScoreMap = {};
  myScores.forEach(s => { myScoreMap[s.submission_id] = s; });

  document.getElementById('judgeProgressText').textContent = `${myScores.length} / ${state.submissions.length} ผลงาน`;

  if (state.submissions.length === 0) {
    grid.innerHTML = `<div class="col-span-full text-center py-12 text-slate-400 bg-white rounded-2xl border border-slate-200">ยังไม่มีผลงานส่งเข้ามาให้ประเมิน</div>`;
    return;
  }

  grid.innerHTML = state.submissions.map(item => {
    const existing = myScoreMap[item.submission_id];
    const isScored = !!existing;
    return `
      <div class="bg-white rounded-2xl border ${isScored ? 'border-emerald-300' : 'border-slate-200'} shadow-sm overflow-hidden flex flex-col">
        <div class="relative h-52 bg-slate-900">
          <img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.submission_id)}" class="w-full h-full object-contain">
          <span class="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-brand-navy/90 text-white text-xs font-bold">${escapeHtml(item.submission_id)}</span>
          ${isScored
            ? `<span class="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold shadow">✓ ให้คะแนนแล้ว (${existing.total_score})</span>`
            : `<span class="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-amber-500 text-white text-xs font-medium shadow">รอให้คะแนน</span>`
          }
        </div>
        <div class="p-4 flex-1 flex flex-col justify-between space-y-3">
          <div>
            <p class="text-xs text-brand-blue font-semibold">${escapeHtml(item.topic)}</p>
            <h4 class="text-sm font-bold text-brand-navy mt-0.5">${escapeHtml(item.full_name)}</h4>
            <p class="text-xs text-slate-600 mt-1 line-clamp-2">"${escapeHtml(item.caption)}"</p>
          </div>
          <button onclick="openScoreModal('${escapeHtml(item.submission_id)}')" class="w-full py-2.5 rounded-xl text-xs font-semibold transition ${isScored ? 'bg-slate-100 hover:bg-slate-200 text-brand-navy' : 'bg-brand-orange hover:bg-brand-orangeHover text-white shadow-xs'}">
            ${isScored ? '✏️ แก้ไขคะแนน' : '⭐ ให้คะแนนผลงานนี้'}
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function openScoreModal(subId) {
  const item = state.submissions.find(s => s.submission_id === subId);
  if (!item || !state.currentJudge) return;

  document.getElementById('scoreTargetSubId').value = subId;
  document.getElementById('scoreModalSubId').textContent = subId;
  document.getElementById('scoreModalTitle').textContent = `ให้คะแนน: ${item.full_name}`;
  document.getElementById('scoreModalImg').src = item.image_url;
  document.getElementById('scoreModalTopic').textContent = item.topic;
  document.getElementById('scoreModalCaption').textContent = item.caption;
  document.getElementById('scoreModalPrompt').textContent = item.prompt;

  const existing = state.scores.find(s => String(s.judge_id) === String(state.currentJudge.judge_id) && s.submission_id === subId);
  state.activeAI=(state.aiEvaluations||[]).find(x=>x.submission_id===subId && x.status==='success');
  const ai=state.activeAI;
  document.getElementById('aiSummary').textContent=ai?'AI แนะนำ '+ai.total_score+'/100 • '+ai.summary:'ยังไม่มีคะแนน AI — กรรมการประเมินเองได้';
  document.getElementById('scoreModalPrompt').textContent=(item.prompt||'')+'\nเครื่องมือ AI: '+(item.ai_tool||'ไม่ระบุ');
  V4_KEYS.forEach((k,i)=>{document.getElementById('rangeC'+(i+1)).value=existing?existing[k]:ai?ai[k]:0;document.getElementById('aiReason'+(i+1)).textContent=ai?'AI: '+ai[k]+' • '+ai['reason_'+k.slice(6)]:'';});
  document.getElementById('scoreComment').value=existing?existing.comment||'':'';
  updateScoreSum();

  const modal = document.getElementById('scoreModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

const V4_KEYS = ['score_accuracy', 'score_communication', 'score_creativity', 'score_ai_application', 'score_visual'];
function updateScoreSum(){let total=0;V4_KEYS.forEach((k,i)=>{const n=Number(document.getElementById('rangeC'+(i+1)).value);total+=n;document.getElementById('valC'+(i+1)).textContent=n;});document.getElementById('scoreTotalDisplay').textContent=total;}
function useAIScore(){if(!state.activeAI)return showToast('ยังไม่มีคะแนน AI','error');V4_KEYS.forEach((k,i)=>document.getElementById('rangeC'+(i+1)).value=state.activeAI[k]);updateScoreSum();}
async function handleScoreSubmit(event) {
  event.preventDefault();
  if (!state.currentJudge) return;

  const payload = {
    action: 'submitScore',
    token: state.currentJudge.token,
    submission_id: document.getElementById('scoreTargetSubId').value,
    ...Object.fromEntries(V4_KEYS.map((k,i)=>[k,Number(document.getElementById('rangeC'+(i+1)).value)])),
    version: (state.submissions.find(x=>x.submission_id===document.getElementById('scoreTargetSubId').value)||{}).version,
    comment: document.getElementById('scoreComment').value.trim()
  };

  showLoader(true, 'กำลังบันทึกคะแนน...');
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();

    if (json.status === 'success') {
      closeModal('scoreModal');
      showToast('บันทึกคะแนนเรียบร้อยแล้ว');
      await fetchAllData(false);
    } else {
      showToast(json.message || 'บันทึกคะแนนไม่สำเร็จ', 'error');
    }
  } catch (err) {
    showToast('เกิดข้อผิดพลาดในการส่งคะแนน', 'error');
  } finally {
    showLoader(false);
  }
}

// ============================================================================
// TAB 4: LEADERBOARD
// ============================================================================
function renderLeaderboard() {
  const podiumEl = document.getElementById('podiumContainer');
  const tbody = document.getElementById('leaderboardTableBody');
  if (!podiumEl || !tbody) return;

  const list = [...state.leaderboard].sort((a, b) => Number(a.rank) - Number(b.rank));

  if (list.length === 0) {
    podiumEl.innerHTML = '';
    tbody.innerHTML = `<tr><td colspan="4" class="py-10 text-center text-slate-400">อยู่ระหว่างการพิจารณาผลงาน · โปรดรอประกาศผลอย่างเป็นทางการ</td></tr>`;
    return;
  }

  // Render Top 3 Podium
  const top3 = list.filter(x=>Number(x.rank)<=3);
  const medalColors = [
    { badge: 'bg-amber-400 text-amber-950', border: 'border-amber-300', label: '🥇 อันดับ 1' },
    { badge: 'bg-slate-300 text-slate-900', border: 'border-slate-300', label: '🥈 อันดับ 2' },
    { badge: 'bg-orange-300 text-orange-950', border: 'border-orange-300', label: '🥉 อันดับ 3' }
  ];

  podiumEl.innerHTML = top3.map((item, idx) => {
    const style = medalColors[Math.min(2,Math.max(0,Number(item.rank)-1))];
    return `
      <div class="bg-white rounded-2xl border-2 ${style.border} p-4 shadow-sm flex items-center gap-4">
        <img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.submission_id)}" class="w-20 h-20 rounded-xl object-cover bg-slate-900 shrink-0 cursor-pointer" onclick="openDetailModal('${escapeHtml(item.submission_id)}')">
        <div class="min-w-0 flex-1">
          <span class="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${style.badge} mb-1">${style.label}</span>
          <h4 class="text-sm font-bold text-brand-navy truncate">${escapeHtml(item.full_name)}</h4>
          <p class="text-xs text-slate-500 truncate">${escapeHtml(item.submission_id)} • ${escapeHtml(item.topic)}</p>
        </div>
      </div>
    `;
  }).join('');

  // Render Table
  tbody.innerHTML = list.map(item => {
    return `
      <tr class="hover:bg-slate-50/80 transition">
        <td class="py-3 px-4 text-center font-bold text-brand-navy">#${escapeHtml(item.rank)}</td>
        <td class="py-3 px-4">
          <div class="flex items-center gap-3">
            <img src="${escapeHtml(item.image_url)}" alt="" class="w-11 h-11 rounded-lg object-cover bg-slate-900 cursor-pointer" onclick="openDetailModal('${escapeHtml(item.submission_id)}')">
            <span class="font-semibold text-xs text-brand-blue">${escapeHtml(item.submission_id)}</span>
          </div>
        </td>
        <td class="py-3 px-4 font-medium text-slate-800">${escapeHtml(item.full_name)}</td>
        <td class="py-3 px-4 text-xs text-slate-600">${escapeHtml(item.topic)}</td>
      </tr>
    `;
  }).join('');
}

// ============================================================================
// UTILITY: XSS ESCAPE
// ============================================================================
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
async function postV2(payload){const r=await fetch(API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload)});return r.json();}
function openAdmin(){const m=document.getElementById('adminModal');m.classList.remove('hidden');m.classList.add('flex');}
async function adminRequest(save){try{const d=document.getElementById('adminDeadline').value;const r=await postV2({action:save?'adminSet':'adminGet',key:document.getElementById('adminKey').value,phase:document.getElementById('adminPhase').value,deadline:d?new Date(d).toISOString():''});if(r.status!=='success')throw Error(r.message);document.getElementById('adminPhase').value=r.settings.phase;document.getElementById('adminDeadline').value=r.settings.deadline?new Date(Date.parse(r.settings.deadline)-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16):'';showToast('สำเร็จ');await fetchAllData(false);}catch(e){showToast(e.message,'error');}}
function clearEditLookup(){state.editSelected=null;state.editPhone=null;state.editEntries=[];const box=document.getElementById('editChoices');if(box){box.replaceChildren();box.classList.add('hidden');}}
function selectEditEntry(entry){state.editSelected=entry.submission_id;state.compressedImageBase64=null;document.getElementById('inputImageFile').value='';for(const [id,k] of Object.entries({inputFullName:'full_name',inputContact:'contact_info',inputTopic:'topic',inputCaption:'caption',inputPrompt:'prompt',inputAITool:'ai_tool'}))document.getElementById(id).value=entry[k]||'';restoreAITools46(entry.ai_tool);document.getElementById('imagePreview').src=entry.image_url;document.getElementById('imagePreviewWrapper').classList.remove('hidden');document.getElementById('uploadPlaceholder').classList.add('hidden');showToast('โหลดผลงานแล้ว');}
async function loadEntry(){const phone=document.getElementById('editPin').value.trim();clearEditLookup();if(!/^0[0-9]{9}$/.test(phone)){showToast('กรุณากรอกเบอร์โทรศัพท์ 10 หลัก','error');return;}showLoader(true);try{const r=await postV2({action:'loadEntry',pin:phone});if(r.status!=='success')throw Error(r.message);if(document.getElementById('editPin').value.trim()!==phone||state.submitMode!=='edit')return;state.editPhone=phone;state.editEntries=r.entries;if(r.entries.length===1){selectEditEntry(r.entries[0]);return;}const box=document.getElementById('editChoices');box.classList.remove('hidden');const label=document.createElement('p');label.textContent='เลือกผลงานที่ต้องการแก้ไข';box.append(label);for(const entry of r.entries){const btn=document.createElement('button');btn.type='button';btn.className='block w-full p-3 text-left rounded-xl bg-purple-100';btn.textContent=entry.topic+' — '+entry.caption;btn.onclick=()=>selectEditEntry(entry);box.append(btn);}}catch(e){showToast(e.message,'error');}finally{showLoader(false);}}
function submissionOpen(){
 const s=state.settings||{};
 return s.phase==='submission' && (!s.deadline || Date.now()<Date.parse(s.deadline));
}
function showSubmissionMessage(message,error=false){
 const el=document.getElementById('submissionMessage');
 el.textContent=message;
 el.className=message?'rounded-xl border p-3 text-sm '+(error?'bg-red-50 text-red-800 border-red-200':'bg-emerald-50 text-emerald-800 border-emerald-200'):'hidden';
}
function updatePhase(){
 const s=state.settings||{}, open=submissionOpen();
 const left=s.deadline?Math.max(0,Math.ceil((Date.parse(s.deadline)-Date.now())/1000)):null;
 const status=!s.phase?'กำลังตรวจสอบสถานะการแข่งขัน':open?'เปิดรับผลงาน':({judging:'กรรมการกำลังให้คะแนน',published:'ประกาศผลแล้ว'}[s.phase]||'ปิดรับผลงาน');
 document.getElementById('phaseBanner').textContent=status+(open&&left!==null?' • เหลือ '+Math.floor(left/60)+' นาที '+left%60+' วินาที':'');
 const banner=document.getElementById('submissionStatus');
 banner.textContent=status+(open?' • สามารถส่งและแก้ไขผลงานได้':s.phase?' • ไม่สามารถส่งหรือแก้ไขผลงานได้':' • กรุณารอสักครู่ หรือกดรีเฟรช');
 banner.className='rounded-xl border p-3 text-sm font-semibold '+(open?'bg-emerald-50 text-emerald-800 border-emerald-200':'bg-amber-50 text-amber-900 border-amber-200');
 const btn=document.getElementById('submitBtn');
 btn.disabled=!open||!!state.sending;
 const label=state.sending?'กำลังส่งผลงาน...':!s.phase?'กำลังตรวจสอบสถานะ...':!open?'ปิดรับผลงานแล้ว':state.submitMode==='edit'?'บันทึกการแก้ไขผลงาน':'ส่งผลงานเข้าประกวด';
 if(btn.textContent.trim()!==label){btn.textContent=label;}
}

setInterval(()=>{if(state.settings)updatePhase();},1000);
async function togglePresentation(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch(e){showToast('อุปกรณ์นี้ไม่รองรับเต็มจอ','info');}}

let aiRunning=false,aiStop=false;
async function aiCall(action,extra={}){const r=await postV2({action,key:document.getElementById('adminKey').value,...extra});if(r.status!=='success')throw Error(r.message);return r;}
function renderAIStatus(r){
 const set=(id,v)=>document.getElementById(id).textContent=v;
 for(const [id,key] of Object.entries({Total:'total',Done:'done',Pending:'pending',Failed:'failed'}))set('aiMetric'+id,r[key]);
 const percent=r.total?Math.round(100*r.done/r.total):0;
 set('aiPercent',percent+'%');document.getElementById('aiBar').style.width=percent+'%';
 set('aiTokens',Number(r.tokens||0).toLocaleString());set('aiModel50',r.model||'ยังไม่ได้ตั้งค่า');set('aiConfirmed',r.confirmed);
 set('aiProgress',`ประเมินแล้วหรือรักษาคะแนนกรรมการ ${r.done}/${r.total} ผลงาน · คะแนน AI ล่าสุด ${r.total-(r.grandMissingIds||[]).length}/${r.total}`);
}
async function aiStatus(){try{renderAIStatus(await aiCall('aiStatus'));}catch(e){showToast(e.message,'error');}}
// V4.9: persisted successful rows are skipped when resuming after pause/reload.
const sleep49=ms=>new Promise(r=>setTimeout(r,ms));
function adminVisible49(){return !document.getElementById('adminModal').classList.contains('hidden');}
async function wait49(ms,report){
 const end=Date.now()+ms;
 while(Date.now()<end&&!aiStop&&adminVisible49()){
  report('รอคิว Gemini · '+Math.ceil((end-Date.now())/1000)+' วินาที (พักได้)');
  await sleep49(Math.min(1000,Math.max(0,end-Date.now())));
 }
}
async function queue49(ids,action,extra,report){
 const queue=[...new Set(ids)],attempts=new Map(),errors=[],total=queue.length;let done=0;
 while(queue.length&&!aiStop&&adminVisible49()){
  const batch=queue.slice(0,3);report('กำลังประเมิน '+batch.join(', ')+' · '+done+'/'+total);
  let r;
  try{r=await aiCall(action,{...extra,ids:batch});}
  catch(e){
   // API validation/authorization errors are not retried blindly; a lost network response is safe to resume.
   if(!(e instanceof TypeError)&&!(e instanceof SyntaxError))throw e;
   r={results:batch.map(id=>({id,state:'retry',error:'การเชื่อมต่อขัดข้อง'})),waitMs:5000};
  }
  if(!Array.isArray(r.results))throw Error('กรุณา Deploy Code.gs V5.0 ก่อน');
  for(const z of r.results){
   if(!batch.includes(z.id))continue;
   if(z.state==='retry'){
    const n=(attempts.get(z.id)||0)+1;attempts.set(z.id,n);
    if(n<3)continue;
   }
   const i=queue.indexOf(z.id);if(i<0)continue;queue.splice(i,1);done++;
   if(!['success','skipped'].includes(z.state))errors.push(z.id+' '+(z.error||'ประเมินไม่สำเร็จ'));
  }
  if(aiStop||!adminVisible49())break;
  if(r.waitMs&&queue.length)await wait49(Math.min(Number(r.waitMs),300000),report);
  else if(!r.results.length)throw Error('ระบบไม่ส่งผลการประเมินกลับมา');
  else if(r.results.some(z=>z.state==='retry')&&queue.length)await wait49(3000,report);
 }
 return {errors,remaining:queue.length,done,total};
}
async function aiBatch(){
 if(aiRunning||grandBusy48)return;
 const force=document.getElementById('aiForceAll').checked;
 if(force&&!confirm('ประเมินใหม่ทุกผลงานที่ยังไม่มีคะแนนกรรมการ? คะแนนเดิมจะถูกเก็บในประวัติและใช้ Token เพิ่มขึ้น'))return;
 aiRunning=true;aiStop=false;setAIBusy(true);
 const report=t=>document.getElementById('aiProgress').textContent=t;
 try{
 const list=await aiCall('aiStatus');if(list.engine!=='5.0')throw Error('กรุณา Deploy Code.gs V5.0 ก่อน');
 const ids=force?list.recheckIds:list.smartIds;
 const result=await queue49(ids,'aiBatch49',{force},report);
 if(!adminVisible49())return;
 renderAIStatus(await aiCall('aiStatus'));
 document.getElementById('aiProgress').textContent+=(result.remaining?' · พักแล้ว กดเริ่มเพื่อทำต่อเฉพาะงานค้าง': ' · จบรอบ')+(result.errors.length?' · ผิดพลาด '+result.errors.length+' รายการ: '+result.errors.join(', '):'');
 }catch(e){if(adminVisible49()){showToast(e.message,'error');report(e.message);}}
 finally{aiRunning=false;document.getElementById('aiForceAll').checked=false;setAIBusy(false);}
}
function setAIBusy(b){document.getElementById('aiStartBtn').disabled=b;document.getElementById('aiForceAll').disabled=b;document.getElementById('aiPauseBtn').disabled=!b;document.querySelectorAll('[data-rank49]').forEach(el=>el.disabled=b);}

function syncAITools46(){const choices=[...document.querySelectorAll('[name="aiToolChoice"]:checked')].map(x=>x.value);const other=document.getElementById('aiToolOther');const active=choices.includes('อื่นๆ');other.disabled=!active;other.classList.toggle('hidden',!active);const value=choices.filter(x=>x!=='อื่นๆ');if(active&&other.value.trim())value.push(other.value.trim());document.getElementById('inputAITool').value=value.join(', ');return value.length>0&&(!active||!!other.value.trim());}
function restoreAITools46(value){const parts=String(value||'').split(',').map(x=>x.trim()).filter(Boolean);const boxes=[...document.querySelectorAll('[name="aiToolChoice"]')];const known=boxes.filter(x=>x.value!=='อื่นๆ');known.forEach(x=>x.checked=parts.some(p=>p.toLowerCase()===x.value.toLowerCase()));const extra=parts.filter(p=>!known.some(x=>x.value.toLowerCase()===p.toLowerCase()));boxes.find(x=>x.value==='อื่นๆ').checked=extra.length>0;document.getElementById('aiToolOther').value=extra.join(', ');syncAITools46();}
function initAITools46(){document.getElementById('aiToolChoices').addEventListener('change',syncAITools46);document.getElementById('aiToolOther').addEventListener('input',syncAITools46);document.getElementById('submissionForm').addEventListener('reset',()=>setTimeout(syncAITools46,0));syncAITools46();}

async function loadPrivateRanking47(){
 const box=document.getElementById('privateRanking');box.textContent='กำลังโหลด...';
 try{const r=await postV2({action:'adminRanking',key:document.getElementById('adminKey').value});if(r.status!=='success')throw Error(r.message);
 if(document.getElementById('adminModal').classList.contains('hidden'))return;
 box.innerHTML=r.ranking.length?'<table class="w-full text-sm text-left"><thead><tr><th>อันดับ</th><th>ผลงาน / ชื่อ</th><th>กรรมการ</th><th>คะแนน</th></tr></thead><tbody>'+r.ranking.map(x=>`<tr class="border-t"><td class="p-2">${escapeHtml(x.rank)}</td><td>${escapeHtml(x.submission_id)} · ${escapeHtml(x.full_name)}</td><td>${escapeHtml(x.judges_count)}</td><td class="font-bold">${Number(x.average_score).toFixed(2)}</td></tr>`).join('')+'</tbody></table>':'ยังไม่มีผลงานที่กรรมการยืนยันครบ';
 }catch(e){box.textContent=e.message;}
}

let grandBusy48=false;
function showRanking49(result,out){
 out.replaceChildren();
 const head=document.createElement('p');head.className='text-sm font-semibold text-purple-900';
 head.textContent=(result.mode==='final'?'Grand Final · คะแนนเปรียบเทียบรอบชิง':result.mode==='jury'?'Deep Evaluation · คะแนนใหม่เฉพาะผู้เข้ารอบ':result.mode==='tie'?'AI Tie-Breaker · คงคะแนนเดิม':'Score Ranking · คะแนนเดิม')+' · '+result.shortlist+'/'+result.total+' ผลงาน';out.append(head);
 const hint=document.createElement('p');hint.className='text-xs text-slate-600';hint.textContent='ผลเสนอแนะสำหรับ Admin เท่านั้น ไม่เปลี่ยนคะแนนกรรมการหรือผลประกาศจริง'+(result.mode==='final'?' · อันดับเฉพาะผู้เข้ารอบชิง คะแนนรอบชิงเท่ากันใช้อันดับร่วม':result.mode==='jury'?' · อันดับเฉพาะกลุ่มผู้เข้ารอบ ไม่เทียบคะแนนใหม่กับผู้ที่ไม่ได้ประเมินรอบสอง':'');out.append(hint);
 const wrap=document.createElement('div');wrap.className='overflow-x-auto';out.append(wrap);
 const table=document.createElement('table');table.className='w-full text-sm text-left';wrap.append(table);
 const tr=table.createTHead().insertRow();for(const label of ['อันดับ','ผลงาน','คะแนนเดิม',...(result.mode==='final'?['คะแนนรอบ 2','คะแนนรอบชิง']:result.mode==='jury'?['คะแนนรอบ 2']:[]),'เหตุผล']){const th=document.createElement('th');th.className='p-2 bg-purple-50 text-purple-950';th.textContent=label;tr.append(th);}
 const tb=table.createTBody();
 for(const r of result.ranking){const row=tb.insertRow();row.className=r.rank<=3?'bg-yellow-50 border-t':'border-t';
  for(const [i,v] of [r.rank,r.id,r.original,...(result.mode==='final'?[r.deep,r.score]:result.mode==='jury'?[r.score]:[]),r.reason||'—'].entries()){const td=row.insertCell();td.className='p-2 '+(i===0?'font-bold text-purple-900':'text-slate-800');td.textContent=v;}
 }
 const token=document.createElement('p');token.className='text-xs text-slate-500';token.textContent='Token รอบนี้ที่ระบบรายงาน: '+Number(result.tokens||0).toLocaleString()+(result.cached?' (ผลบันทึกเดิม ไม่เรียก API ซ้ำ)':'');out.append(token);
}
async function rankRequest49(mode,report){
 let retries=0;
 for(let n=0;n<60&&!aiStop&&adminVisible49();n++){
  let r;try{r=await aiCall('ranking49',{mode});}catch(e){if(!(e instanceof TypeError)&&!(e instanceof SyntaxError))throw e;r={waitMs:5000,retry:true};}
  if(!r.waitMs)return r;
  if(r.retry&&++retries>=3)throw Error('Gemini ยังไม่พร้อมหลังลอง 3 ครั้ง กรุณากดทำต่อภายหลัง');
  await wait49(Math.min(r.waitMs,300000),report);
 }
 if(!aiStop)throw Error('Gemini ยังไม่พร้อม กรุณาลองใหม่ภายหลัง');
 return null;
}
async function grandRun48(mode){
 if(grandBusy48||aiRunning)return;
 grandBusy48=true;aiStop=false;setAIBusy(true);
 const out=document.getElementById('grandOutput48');out.replaceChildren();
 const status=document.createElement('p');status.className='text-sm text-purple-900';out.append(status);
 const report=t=>{status.textContent=t;document.getElementById('aiProgress').textContent=t;};
 try{
  const initial=await aiCall('aiStatus');if(initial.engine!=='5.0')throw Error('กรุณา Deploy Code.gs V5.0 ก่อน');
  if(initial.grandMissingIds.length){
   if(mode==='score')throw Error('ยังขาดคะแนน AI '+initial.grandMissingIds.length+' ผลงาน กรุณาประเมินให้ครบก่อน (โหมดนี้ไม่เรียก Gemini)');
   if(!confirm('ยังขาดคะแนน AI '+initial.grandMissingIds.length+' ผลงาน ต้องเติมคะแนนก่อนจัดอันดับ โดยไม่แก้คะแนนกรรมการ ดำเนินการหรือไม่?'))return;
   const prep=await queue49(initial.grandMissingIds,'aiBatch49',{grandPrep:true},report);
   if(aiStop||!adminVisible49())return;
   if(prep.errors.length||prep.remaining)throw Error('ยังเติมคะแนนไม่ครบ: '+prep.errors.join(', '));
   renderAIStatus(await aiCall('aiStatus'));
  }
  report('กำลังจัดอันดับ…');const firstMode=mode==='final'?'jury':mode;let result=await rankRequest49(firstMode,report);if(!result||aiStop||!adminVisible49())return;
  if((mode==='jury'||mode==='final')&&result.missingIds.length){
   if(!confirm('Grand Jury ประเมินภาพรอบสอง '+result.missingIds.length+' จาก '+result.shortlist+' ผลงานผู้เข้ารอบ โดยเก็บคะแนนเดิมทุกชิ้น ดำเนินการหรือไม่?'))return;
   const prep=await queue49(result.missingIds,'juryBatch49',{snapshot:result.snapshot},report);
   if(aiStop||!adminVisible49())return;
   if(prep.errors.length||prep.remaining)throw Error('รอบสองยังไม่ครบ: '+prep.errors.join(', '));
   result=await rankRequest49(firstMode,report);
  }
  if(!result||aiStop||!adminVisible49())return;
  if(result.missingIds.length)throw Error('ยังประเมินรอบสองไม่ครบ กรุณากดทำต่อ');
  if(mode==='final'){
   if(!confirm('เปรียบเทียบ TOP 5 พร้อมกัน (รวมคะแนนเสมอที่จุดตัด) เพื่อเสนออันดับ 1–3? คะแนนจริงจะไม่เปลี่ยน')){showRanking49(result,out);return;}
   report('กำลังเปรียบเทียบผู้เข้ารอบชิง…');result=await rankRequest49('final',report);
   if(!result||aiStop||!adminVisible49())return;
   if(result.missingIds.length)throw Error('คะแนนรอบสองเปลี่ยน กรุณากดทำต่อ');
  }
  showRanking49(result,out);renderAIStatus(await aiCall('aiStatus'));
 }catch(e){if(adminVisible49()){status.textContent=e.message;if(!out.contains(status))out.prepend(status);showToast(e.message,'error');}}
 finally{grandBusy48=false;setAIBusy(false);if(aiStop&&adminVisible49())status.textContent='พักแล้ว · คะแนนที่บันทึกไว้จะถูกนำมาใช้ต่อ';}
}

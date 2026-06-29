/* ========================================
   DropLink — Frontend Application Logic
   ======================================== */

(function () {
  'use strict';

  // --- DOM Elements ---
  const $ = (sel) => document.querySelector(sel);
  const uploadView = $('#upload-view');
  const downloadView = $('#download-view');
  const dropZone = $('#drop-zone');
  const dropContent = dropZone.querySelector('.drop-zone-content');
  const filePreview = $('#file-preview');
  const fileInput = $('#file-input');
  const fileName = $('#file-name');
  const fileSize = $('#file-size');
  const fileTypeIcon = $('#file-type-icon');
  const btnRemove = $('#btn-remove');
  const durationSlider = $('#duration-slider');
  const durationInput = $('#duration-input');
  const presets = document.querySelectorAll('.preset');
  const btnUpload = $('#btn-upload');
  const progressSection = $('#progress-section');
  const progressFill = $('#progress-fill');
  const progressPercent = $('#progress-percent');
  const progressStatus = $('#progress-status');
  const progressDetail = $('#progress-detail');
  const resultSection = $('#result-section');
  const resultLink = $('#result-link');
  const btnCopy = $('#btn-copy');
  const resultFilename = $('#result-filename');
  const resultFilesize = $('#result-filesize');
  const resultExpires = $('#result-expires');
  const btnNew = $('#btn-new');
  const statFiles = $('#stat-files');
  const statStorage = $('#stat-storage');

  // Download view
  const downloadCard = $('#download-card');
  const errorCard = $('#error-card');
  const dlFilename = $('#dl-filename');
  const dlSize = $('#dl-size');
  const dlDownloads = $('#dl-downloads');
  const countdownTimer = $('#countdown-timer');
  const countdownBarFill = $('#countdown-bar-fill');
  const btnDownload = $('#btn-download');
  const errorTitle = $('#error-title');
  const errorText = $('#error-text');

  let selectedFile = null;
  let countdownInterval = null;

  // --- Routing ---
  function init() {
    const params = new URLSearchParams(window.location.search);
    const fileId = params.get('id');

    if (fileId) {
      showDownloadView(fileId);
    } else {
      showUploadView();
    }

    fetchStats();
  }

  function showUploadView() {
    uploadView.classList.remove('hidden');
    downloadView.classList.add('hidden');
  }

  function showDownloadView(id) {
    uploadView.classList.add('hidden');
    downloadView.classList.remove('hidden');
    loadFileInfo(id);
  }

  // --- Stats ---
  async function fetchStats() {
    try {
      const res = await fetch('/api/stats');
      const data = await res.json();
      statFiles.textContent = data.activeLinks;
      statStorage.textContent = data.totalStorageFormatted;
    } catch (e) {
      // silent fail
    }
  }

  // --- Drag & Drop ---
  dropZone.addEventListener('click', (e) => {
    if (!selectedFile && e.target !== btnRemove && !btnRemove.contains(e.target)) {
      fileInput.click();
    }
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });

  dropZone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      selectFile(files[0]);
    }
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files.length > 0) {
      selectFile(fileInput.files[0]);
    }
  });

  function selectFile(file) {
    const maxSize = 2 * 1024 * 1024 * 1024; // 2 GB
    if (file.size > maxSize) {
      showToast('File is too large. Maximum size is 2 GB.');
      return;
    }

    selectedFile = file;
    fileName.textContent = file.name;
    fileSize.textContent = formatBytes(file.size);
    fileTypeIcon.textContent = getFileEmoji(file.name);

    dropContent.classList.add('hidden');
    filePreview.classList.remove('hidden');
    dropZone.classList.add('has-file');
    btnUpload.disabled = false;
  }

  btnRemove.addEventListener('click', (e) => {
    e.stopPropagation();
    clearFile();
  });

  function clearFile() {
    selectedFile = null;
    fileInput.value = '';
    dropContent.classList.remove('hidden');
    filePreview.classList.add('hidden');
    dropZone.classList.remove('has-file');
    btnUpload.disabled = true;
  }

  // --- Duration ---
  durationSlider.addEventListener('input', () => {
    durationInput.value = durationSlider.value;
    updatePresetActive();
  });

  durationInput.addEventListener('input', () => {
    let val = parseInt(durationInput.value) || 1;
    val = Math.max(1, Math.min(168, val));
    durationSlider.value = val;
    updatePresetActive();
  });

  durationInput.addEventListener('blur', () => {
    let val = parseInt(durationInput.value) || 1;
    val = Math.max(1, Math.min(168, val));
    durationInput.value = val;
    durationSlider.value = val;
  });

  presets.forEach((btn) => {
    btn.addEventListener('click', () => {
      const hours = parseInt(btn.dataset.hours);
      durationSlider.value = hours;
      durationInput.value = hours;
      updatePresetActive();
    });
  });

  function updatePresetActive() {
    const val = parseInt(durationSlider.value);
    presets.forEach((btn) => {
      btn.classList.toggle('active', parseInt(btn.dataset.hours) === val);
    });
  }

  // --- Upload ---
  btnUpload.addEventListener('click', uploadFile);

  function uploadFile() {
    if (!selectedFile) return;

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('hours', durationInput.value);

    const xhr = new XMLHttpRequest();

    // Show progress
    btnUpload.classList.add('hidden');
    progressSection.classList.remove('hidden');
    resultSection.classList.add('hidden');

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        progressFill.style.width = pct + '%';
        progressPercent.textContent = pct + '%';
        progressDetail.textContent = `${formatBytes(e.loaded)} of ${formatBytes(e.total)}`;

        if (pct === 100) {
          progressStatus.textContent = 'Processing...';
        }
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status === 200) {
        const data = JSON.parse(xhr.responseText);
        showResult(data);
        fetchStats();
      } else {
        let msg = 'Upload failed.';
        try {
          msg = JSON.parse(xhr.responseText).error || msg;
        } catch (e) {}
        showToast(msg);
        resetUploadUI();
      }
    });

    xhr.addEventListener('error', () => {
      showToast('Upload failed. Check your connection.');
      resetUploadUI();
    });

    xhr.addEventListener('abort', () => {
      showToast('Upload cancelled.');
      resetUploadUI();
    });

    xhr.open('POST', '/api/upload');
    xhr.send(formData);
  }

  function showResult(data) {
    progressSection.classList.add('hidden');
    resultSection.classList.remove('hidden');

    resultLink.value = data.link;
    resultFilename.textContent = data.originalName;
    resultFilesize.textContent = formatBytes(data.size);
    resultExpires.textContent = formatExpiry(data.expiresAt);
  }

  function resetUploadUI() {
    progressSection.classList.add('hidden');
    btnUpload.classList.remove('hidden');
    progressFill.style.width = '0%';
    progressPercent.textContent = '0%';
    progressStatus.textContent = 'Uploading...';
    progressDetail.textContent = '';
  }

  // Copy link
  btnCopy.addEventListener('click', () => {
    resultLink.select();
    navigator.clipboard.writeText(resultLink.value).then(() => {
      btnCopy.classList.add('copied');
      btnCopy.innerHTML = '✓';
      showToast('Link copied to clipboard!');
      setTimeout(() => {
        btnCopy.classList.remove('copied');
        btnCopy.innerHTML = `<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><rect x="6" y="6" width="10" height="10" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M4 12V4a2 2 0 012-2h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
      }, 2000);
    });
  });

  // Upload another
  btnNew.addEventListener('click', () => {
    clearFile();
    resetUploadUI();
    resultSection.classList.add('hidden');
    btnUpload.classList.remove('hidden');
  });

  // --- Download View ---
  async function loadFileInfo(id) {
    try {
      const res = await fetch(`/api/file/${id}`);

      if (!res.ok) {
        const err = await res.json();
        showError(
          res.status === 410 ? 'Link Expired' : 'Link Not Found',
          err.error || 'This download link is no longer available.'
        );
        return;
      }

      const data = await res.json();
      dlFilename.textContent = data.originalName;
      dlSize.textContent = formatBytes(data.size);
      dlDownloads.textContent = `${data.downloads} download${data.downloads !== 1 ? 's' : ''}`;

      startCountdown(data.uploadedAt, data.expiresAt);

      btnDownload.addEventListener('click', () => {
        window.location.href = `/api/download/${id}`;
      });

    } catch (e) {
      showError('Connection Error', 'Could not reach the server. Please try again.');
    }
  }

  function showError(title, text) {
    downloadCard.classList.add('hidden');
    errorCard.classList.remove('hidden');
    errorTitle.textContent = title;
    errorText.textContent = text;
  }

  function startCountdown(uploadedAt, expiresAt) {
    const totalDuration = expiresAt - uploadedAt;

    function update() {
      const now = Date.now();
      const remaining = expiresAt - now;

      if (remaining <= 0) {
        countdownTimer.textContent = '00:00:00';
        countdownBarFill.style.width = '0%';
        clearInterval(countdownInterval);
        showError('Link Expired', 'This download link has expired. The file has been automatically deleted.');
        return;
      }

      const hours = Math.floor(remaining / 3600000);
      const mins = Math.floor((remaining % 3600000) / 60000);
      const secs = Math.floor((remaining % 60000) / 1000);

      countdownTimer.textContent =
        String(hours).padStart(2, '0') + ':' +
        String(mins).padStart(2, '0') + ':' +
        String(secs).padStart(2, '0');

      const pct = (remaining / totalDuration) * 100;
      countdownBarFill.style.width = pct + '%';
    }

    update();
    countdownInterval = setInterval(update, 1000);
  }

  // --- Helpers ---
  function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  function formatExpiry(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = timestamp - now.getTime();

    if (diff <= 0) return 'Expired';

    const hours = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);

    if (hours > 24) {
      const days = Math.floor(hours / 24);
      const remHours = hours % 24;
      return `in ${days}d ${remHours}h`;
    }

    return `in ${hours}h ${mins}m`;
  }

  function getFileEmoji(name) {
    const ext = name.split('.').pop().toLowerCase();
    const map = {
      pdf: '📕', doc: '📘', docx: '📘', txt: '📄', rtf: '📄',
      xls: '📊', xlsx: '📊', csv: '📊',
      ppt: '📙', pptx: '📙',
      jpg: '🖼️', jpeg: '🖼️', png: '🖼️', gif: '🖼️', svg: '🖼️', webp: '🖼️', bmp: '🖼️',
      mp4: '🎬', mov: '🎬', avi: '🎬', mkv: '🎬', webm: '🎬',
      mp3: '🎵', wav: '🎵', flac: '🎵', ogg: '🎵', aac: '🎵',
      zip: '📦', rar: '📦', '7z': '📦', tar: '📦', gz: '📦',
      exe: '⚙️', msi: '⚙️', dmg: '⚙️', apk: '⚙️',
      js: '💛', ts: '💙', py: '🐍', java: '☕', rb: '💎', go: '🐹',
      html: '🌐', css: '🎨', json: '📋', xml: '📋', yml: '📋', yaml: '📋',
      iso: '💿', img: '💿',
      psd: '🎨', ai: '🎨', fig: '🎨',
    };
    return map[ext] || '📄';
  }

  // --- Toast ---
  function showToast(message) {
    let toast = document.querySelector('.toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.classList.remove('show');

    // Force reflow
    void toast.offsetHeight;

    toast.classList.add('show');

    setTimeout(() => {
      toast.classList.remove('show');
    }, 3000);
  }

  // --- Init ---
  init();
})();

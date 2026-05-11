;(function(){
  if (typeof JSZip === 'undefined') return;

  function logBannerDownload(localization, bannerCount, promo) {
    fetch('/log_download.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ localization, bannerCount, promo })
    });
  }

  function blobToArrayBuffer(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsArrayBuffer(blob);
    });
  }

  async function addTask(template, txt, sizeInput) {
    const formData = new FormData();
    formData.append('video_path', template.video_url);
    formData.append('promo_text', txt);
    formData.append('text_size', sizeInput && sizeInput.value ? sizeInput.value : (template.text_size || 45));
    formData.append('skew_angle', template.skew_angle || 0);
    formData.append('text_alignment', template.text_alignment || 'center');
    formData.append('text_color', template.text_color || '#000000');
    formData.append('position_x', template.position_x || 0);
    formData.append('position_y', template.position_y || 0);
    formData.append('promo_start', template.promo_start || 0);
    formData.append('promo_end', template.promo_end || 0);

    const resp = await fetch('/add_task.php', { method: 'POST', body: formData });
    if (!resp.ok) throw new Error('Failed to add task');
    const data = await resp.json();
    return data.task_id;
  }

  async function waitForTask(taskId, maxWait = 300000) {
    const start = Date.now();
    while (Date.now() - start < maxWait) {
      await new Promise(r => setTimeout(r, 2000));
      try {
        const resp = await fetch(`/check_status.php?task_id=${encodeURIComponent(taskId)}`);
        if (!resp.ok) continue;
        const data = await resp.json();
        if (!data.task) continue;
        if (data.task.status === 'completed') return data.task;
        if (data.task.status === 'failed') throw new Error(data.task.error || 'Task failed');
      } catch(e) {
        if (e.message && (e.message.includes('failed') || e.message.includes('Failed'))) throw e;
      }
    }
    throw new Error('Timeout waiting for task');
  }

  async function processSelectedViaQueue(selectedItems, txt, sizeInput, hooks) {
    const items = Array.from(selectedItems);
    const tasks = [];

    for (const item of items) {
      try {
        const imgEl = item.querySelector('img');
        if (!imgEl) continue;
        const imageId = imgEl.getAttribute('data-image-id');
        const template = Array.isArray(window.templates) ? window.templates.find(t => t.image_id == imageId) : null;
        if (!template || !template.video_url) continue;

        const taskId = await addTask(template, txt, sizeInput);
        tasks.push({ taskId, item, template });
      } catch(e) {
        console.error('Failed to add task:', e);
        if (hooks && hooks.onDone) try { hooks.onDone(item, false); } catch(_) {}
      }
    }

    const out = [];
    for (const { taskId, item, template } of tasks) {
      try {
        await waitForTask(taskId);

        const geo = (template.geo || 'GEO').toString().trim().toUpperCase();
        const cur = (template.currency || 'CUR').toString().trim().toUpperCase();
        const dir = (template.direction || 'DIR').toString().trim().toUpperCase();
        const downloadUrl = `/download_task.php?task_id=${encodeURIComponent(taskId)}&geo=${encodeURIComponent(geo)}&cur=${encodeURIComponent(cur)}&dir=${encodeURIComponent(dir)}`;

        const resp = await fetch(downloadUrl);
        if (!resp.ok) throw new Error('Download failed');
        const blob = await resp.blob();
        const filename = `${txt}_${geo}_${cur}_${dir}_${template.image_id}.mp4`;

        if (hooks && hooks.onDone) try { hooks.onDone(item, true); } catch(_) {}
        out.push({ filename, blob });
      } catch(e) {
        console.error('Task failed:', taskId, e);
        if (hooks && hooks.onDone) try { hooks.onDone(item, false); } catch(_) {}
      }
    }

    return out;
  }

  async function handleManyDownloadZip(ev) {
    const manyBtn = document.getElementById('manyImagesBtn');
    const oneBtn = document.getElementById('oneImageBtn');
    if (!manyBtn || !oneBtn) return;
    if (!manyBtn.classList.contains('selected')) return;

    const selectedItems = document.querySelectorAll('.gallery-item-wrapper.selected');
    if (!selectedItems || selectedItems.length === 0) return;

    ev.stopImmediatePropagation();
    ev.preventDefault();

    try {
      const textInput = document.getElementById('textInput');
      const sizeInput = document.getElementById('textSizeInput');
      const geoSelect = document.getElementById('geoSelect');
      const currencySelect = document.getElementById('currencySelect');
      const txt = textInput && textInput.value ? textInput.value.trim().toUpperCase() : '';
      if (!txt) { alert('Пожалуйста, введите промокод'); return; }

      function ensureSpinnerStyles() {
        if (document.getElementById('zip-inline-spinner-style')) return;
        const style = document.createElement('style');
        style.id = 'zip-inline-spinner-style';
        style.textContent = '@keyframes zipSpin { to { transform: rotate(360deg); } } .zip-inline-spinner { width: 24px; height: 24px; border: 3px solid rgba(0,0,0,0.1); border-top-color: rgb(183,187,190); border-radius: 50%; animation: zipSpin 0.8s linear infinite; }';
        document.head.appendChild(style);
      }
      ensureSpinnerStyles();

      function ensureSpinnerOn(wrapper) {
        try {
          if (!wrapper.__oldPosition) {
            wrapper.__oldPosition = wrapper.style.position || '';
            if (!wrapper.style.position || wrapper.style.position === '') wrapper.style.position = 'relative';
          }
          let sp = wrapper.querySelector('.item-spinner-overlay');
          if (!sp) {
            sp = document.createElement('div');
            sp.className = 'item-spinner-overlay';
            sp.style.cssText = 'position:absolute;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.6)';
            const s = document.createElement('div');
            s.className = 'zip-inline-spinner';
            sp.appendChild(s);
            wrapper.appendChild(sp);
          } else {
            sp.style.display = 'flex';
          }
        } catch(_) {}
      }

      function removeSpinnerOn(wrapper) {
        try {
          const sp = wrapper.querySelector('.item-spinner-overlay');
          if (sp) sp.remove();
          if (wrapper.__oldPosition !== undefined) {
            wrapper.style.position = wrapper.__oldPosition;
            delete wrapper.__oldPosition;
          }
        } catch(_) {}
      }

      Array.from(selectedItems).forEach(ensureSpinnerOn);

      const files = await processSelectedViaQueue(selectedItems, txt, sizeInput, {
        onDone: (item) => removeSpinnerOn(item)
      });

      if (!files.length) { alert('Не удалось обработать файлы'); return; }

      const zip = new JSZip();
      for (const { filename, blob } of files) {
        const ab = await blobToArrayBuffer(blob);
        zip.file(filename, ab);
      }

      const geo = geoSelect && geoSelect.value ? geoSelect.value.trim().toUpperCase() : 'GEO';
      const cur = currencySelect && currencySelect.value ? currencySelect.value.trim().toUpperCase() : 'CUR';
      const zipName = `${txt}_${geo}_${cur}.zip`;

      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const a = document.createElement('a');
      a.download = zipName;
      a.href = URL.createObjectURL(zipBlob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 100);

      const localization = `${geo}_${cur}`;
      logBannerDownload(localization, files.length, txt);
    } catch(e) {
      alert('Произошла ошибка при создании архива. Пожалуйста, попробуйте еще раз.');
      console.error(e);
    } finally {
      try {
        document.querySelectorAll('.gallery-item-wrapper .item-spinner-overlay').forEach(el => el.remove());
      } catch(_) {}
    }
  }

  document.addEventListener('click', function(ev) {
    const el = ev.target;
    if (!el) return;
    const isDownload = (el.id === 'downloadBtn') || (el.closest && el.closest('#downloadBtn'));
    if (!isDownload) return;
    handleManyDownloadZip(ev);
  }, true);
})();

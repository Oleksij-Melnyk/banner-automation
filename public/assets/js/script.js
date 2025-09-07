//import '../css/index.css'
(function() {
  const downloadBtn    = document.getElementById('downloadBtn');
  const textInput      = document.getElementById('textInput');
  const sizeInput      = document.getElementById('textSizeInput');
  const skewAngleInput = document.getElementById('skew_angle');
  const canvas         = document.getElementById('canvas');
  const ctx            = canvas.getContext('2d');
  const geoSelect      = document.getElementById('geoSelect');
  const currencySelect = document.getElementById('currencySelect');
  const directionSelect = document.getElementById('directionSelect');
  const oneImageBtn = document.getElementById('oneImageBtn');
  const manyImagesBtn = document.getElementById('manyImagesBtn');
  const canvasContainer = document.getElementById('canvasContainer');
  const galleryContainer = document.getElementById('galleryContainer');
  const selectAllBtn = document.querySelector('.select-all-btn');
  const selectAllImg = selectAllBtn?.querySelector('img');
  const previewVideo   = document.getElementById('previewVideo');
  const playPauseBtn   = document.getElementById('playPauseBtn');

  let currentFontSize = 45;

  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.onload = () => {
    if (sizeInput) sizeInput.value = currentFontSize;
    const spinner = document.querySelector('.spinner');
    if (spinner) {
      spinner.style.display = 'none';
    }
  };
  image.onerror = () => {
    const spinner = document.querySelector('.spinner');
    if (spinner) {
      spinner.style.display = 'none';
    }
  };
  image.src = '';

  let isSelectAllActive = false;
  let currentTemplate = null;
  let isRendering = false;
  let rafId = null;

  selectAllBtn?.addEventListener('click', function() {
    isSelectAllActive = !isSelectAllActive;
    const visibleWrappers = Array.from(galleryContainer.querySelectorAll('.gallery-item-wrapper'));
    
    visibleWrappers.forEach(wrapper => {
      if (isSelectAllActive) {
        wrapper.classList.add('selected');
        if (!wrapper.querySelector('.check-icon')) {
          const checkIcon = document.createElement('img');
          checkIcon.src = 'assets/images/check_circle_outline.svg';
          checkIcon.classList.add('check-icon');
          wrapper.appendChild(checkIcon);
        }
      } else {
        wrapper.classList.remove('selected');
        const checkIcon = wrapper.querySelector('.check-icon');
        if (checkIcon) {
          checkIcon.remove();
        }
      }
    });

    selectAllImg.src = isSelectAllActive ? 'assets/images/check_box.svg' : 'assets/images/check_box_outline_blank.svg';
    updateDownloadButtonState();
  });

  function selectDisplayMode(mode) {
    if (mode === 'one') {
      oneImageBtn?.classList.add('selected');
      manyImagesBtn?.classList.remove('selected');
      canvasContainer.style.display = 'flex';
      galleryContainer.style.display = 'none';
      downloadBtn.disabled = false;
      isSelectAllActive = false;
      if (selectAllImg) {
        selectAllImg.src = 'assets/images/check_box_outline_blank.svg';
      }
      selectAllBtn.disabled = true;
      selectAllBtn.style.opacity = '0.5';
      selectAllBtn.style.cursor = 'not-allowed';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.style.backgroundImage = '';
      canvas.width = 1000;
      canvas.height = 1000;
      // показать кнопку плей, если у шаблона есть видео
      if (currentTemplate && currentTemplate.video_url) {
        if (playPauseBtn) playPauseBtn.style.display = 'block';
      } else if (playPauseBtn) {
        playPauseBtn.style.display = 'none';
      }
    } else if (mode === 'many') {
      manyImagesBtn?.classList.add('selected');
      oneImageBtn?.classList.remove('selected');
      canvasContainer.style.display = 'none';
      galleryContainer.style.display = 'flex';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      loadGalleryImages();
      updateDownloadButtonState();
      selectAllBtn.disabled = false;
      selectAllBtn.style.opacity = '1';
      selectAllBtn.style.cursor = 'pointer';
      // остановить проигрывание при переходе в many
      stopRendering();
      if (previewVideo) {
        try { previewVideo.pause(); } catch (e) {}
      }
      if (playPauseBtn) {
        playPauseBtn.style.display = 'none';
        setPlayButtonLabel(false);
      }
    }
  }

  function updateDownloadButtonState() {
    const selectedImages = document.querySelectorAll('.gallery-item-wrapper.selected');
    downloadBtn.disabled = selectedImages.length === 0;
  }

  function loadGalleryImages() {
    if (!galleryContainer) return;
    galleryContainer.innerHTML = ''; 

    const selectedGeo = geoSelect.value;
    const selectedCurrency = currencySelect.value;

    const filteredTemplates = window.templates.filter(template => {
      const hasGeo = !selectedGeo || template.geo === selectedGeo;
      const hasCurrency = !selectedCurrency || template.currency === selectedCurrency;
      const hasDirection = !directionSelect.value || directionSelect.value === 'all' || template.direction === directionSelect.value;
      return hasGeo && hasCurrency && hasDirection;
    });

    filteredTemplates.forEach(template => {
      const wrapper = document.createElement('div');
      wrapper.classList.add('gallery-item-wrapper');
      
      // Создаем превью для отображения
      const preview = document.createElement('img');
      preview.crossOrigin = 'anonymous';
      
      // Проверяем, что у нас есть правильные URL
      if (!template.preview_url && !template.image_url) {
        console.error('Template missing both preview_url and image_url:', template);
      }
      
      preview.src = template.preview_url || template.image_url; // fallback для совместимости
      preview.alt = template.template_name || 'Template Preview';
      preview.setAttribute('data-template-id', template.id);
      preview.setAttribute('data-image-id', template.image_id);
      
      // Добавляем обработчики ошибок
      preview.onerror = function() {
        console.error('Failed to load image:', this.src);
        this.style.display = 'none';
        const errorDiv = document.createElement('div');
        errorDiv.textContent = 'Ошибка загрузки изображения';
        errorDiv.style.color = 'red';
        errorDiv.style.padding = '20px';
        errorDiv.style.textAlign = 'center';
        wrapper.appendChild(errorDiv);
      };
      
      preview.onload = function() {
        console.log('Successfully loaded image:', this.src);
      };
      
      preview.addEventListener('click', function(e) {
        if (e.button === 0) {
          selectDisplayMode('one');
          const spinner = document.querySelector('.spinner');
          if (spinner) {
            spinner.style.display = 'block';
          }
          currentTemplate = template;
          // Синхронизируем поле размера текста с шаблоном
          if (sizeInput && template.text_size) {
            sizeInput.value = template.text_size;
          }
          // Автоматически устанавливаем гео и валюту из выбранной картинки
          if (geoSelect && template.geo) {
            geoSelect.value = template.geo;
          }
          if (currencySelect && template.currency) {
            currencySelect.value = template.currency;
          }
          prepareVideo(currentTemplate);
          drawOneVideo(currentTemplate);
          if (spinner) {
            spinner.style.display = 'none';
          }
        }
      });

      wrapper.addEventListener('contextmenu', function(e) {
        e.preventDefault(); 
        wrapper.classList.toggle('selected');
        
        if (wrapper.classList.contains('selected')) {
          if (!wrapper.querySelector('.check-icon')) {
            const checkIcon = document.createElement('img');
            checkIcon.src = 'assets/images/check_circle_outline.svg';
            checkIcon.classList.add('check-icon');
            wrapper.appendChild(checkIcon);
          }
        } else {
          const checkIcon = wrapper.querySelector('.check-icon');
          if (checkIcon) {
            checkIcon.remove();
          }
        }
        updateDownloadButtonState();
      });
      
      wrapper.appendChild(preview);
      galleryContainer.appendChild(wrapper);
    });
    updateDownloadButtonState();
  }

  oneImageBtn?.addEventListener('click', () => selectDisplayMode('one'));
  manyImagesBtn?.addEventListener('click', () => selectDisplayMode('many'));

  function logBannerDownload(localization, bannerCount, promo) {
    fetch('/log_download.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ localization, bannerCount, promo })
    });
  }

  async function downloadVideo() {
    if (!currentTemplate) return;
    
    const txt = textInput && textInput.value ? textInput.value.trim().toUpperCase() : '';
    if (!txt) {
      alert('Пожалуйста, введите промокод');
      return;
    }
    
    if (!currentTemplate.video_url) {
      alert('Видео файл не найден');
      return;
    }
    
    // Показываем спиннер
    const spinner = document.querySelector('.spinner');
    if (spinner) {
      spinner.style.display = 'block';
    }
    
    try {
      // Отправляем запрос на обработку видео
      const formData = new FormData();
      formData.append('video_path', currentTemplate.video_url);
      formData.append('promo_text', txt);
      formData.append('text_size', sizeInput && sizeInput.value ? sizeInput.value : currentTemplate.text_size || 45);
      formData.append('skew_angle', currentTemplate.skew_angle || 0);
      formData.append('text_alignment', currentTemplate.text_alignment || 'center');
      formData.append('text_color', currentTemplate.text_color || '#000000');
      formData.append('position_x', currentTemplate.position_x || 0);
      formData.append('position_y', currentTemplate.position_y || 0);
      
      const response = await fetch('/process_video.php', {
        method: 'POST',
        body: formData
      });
      
      if (!response.ok) {
        // Если ответ не успешный, пытаемся получить JSON с ошибкой
        try {
          const errorResult = await response.json();
          throw new Error(errorResult.error || 'HTTP error: ' + response.status);
        } catch (jsonError) {
          throw new Error('HTTP error: ' + response.status);
        }
      }
      
      // Получаем blob из ответа (видео поток)
      const videoBlob = await response.blob();
      
      // Создаем ссылку для скачивания
      const geo = geoSelect && geoSelect.value ? geoSelect.value.trim().toUpperCase() : 'GEO';
      const cur = currencySelect && currencySelect.value ? currencySelect.value.trim().toUpperCase() : 'CUR';
      const dir = directionSelect && directionSelect.value ? directionSelect.value.trim().toUpperCase() : 'DIR';
      const filename = `${txt}_${geo}_${cur}_${dir}.mp4`;
      
      const link = document.createElement('a');
      link.download = filename;
      link.href = URL.createObjectURL(videoBlob);
      link.click();
      
      // Освобождаем память
      URL.revokeObjectURL(link.href);
      
      const localization = `${geo}_${cur}`;
      logBannerDownload(localization, 1, txt);
    } catch (error) {
      console.error('Error processing video:', error);
      alert('Ошибка при обработке видео: ' + error.message);
    } finally {
      // Скрываем спиннер
      if (spinner) {
        spinner.style.display = 'none';
      }
    }
  }

  async function processVideosInParallel(items, concurrencyLimit = 2) {
    const results = [];
    const chunks = [];
    for (let i = 0; i < items.length; i += concurrencyLimit) {
      chunks.push(items.slice(i, i + concurrencyLimit));
    }
    
    for (const chunk of chunks) {
      const chunkPromises = chunk.map(async (item) => {
        try {
          const imgEl = item.querySelector('img');
          if (!imgEl) {
            console.error('Image element not found in selected item');
            return null;
          }
          const imageId = imgEl.getAttribute('data-image-id');
          const template = window.templates.find(t => t.image_id == imageId);
          if (!template) {
            console.error('Template not found for image ID:', imageId);
            return null;
          }
          
          if (!template.video_url) {
            console.error('Video URL not found for template:', template.id);
            return null;
          }
          
          const txt = textInput && textInput.value ? textInput.value.trim().toUpperCase() : '';
          if (!txt) {
            console.error('Promo text is required');
            return null;
          }
          
          // Отправляем запрос на обработку видео
          const formData = new FormData();
          formData.append('video_path', template.video_url);
          formData.append('promo_text', txt);
          formData.append('text_size', sizeInput && sizeInput.value ? sizeInput.value : template.text_size || 45);
          formData.append('skew_angle', template.skew_angle || 0);
          formData.append('text_alignment', template.text_alignment || 'center');
          formData.append('text_color', template.text_color || '#000000');
          formData.append('position_x', template.position_x || 0);
          formData.append('position_y', template.position_y || 0);
          
          const response = await fetch('/process_video.php', {
            method: 'POST',
            body: formData
          });
          
          if (!response.ok) {
            // Если ответ не успешный, пытаемся получить JSON с ошибкой
            try {
              const errorResult = await response.json();
              throw new Error(errorResult.error || 'HTTP error: ' + response.status);
            } catch (jsonError) {
              throw new Error('HTTP error: ' + response.status);
            }
          }
          
          // Получаем blob из ответа (видео поток)
          const videoBlob = await response.blob();
          
          return {
            filename: `${txt}_${template.geo || 'GEO'}_${template.currency || 'CUR'}_${template.direction || 'DIR'}_${template.image_id}.mp4`,
            videoBlob: videoBlob
          };
        } catch (error) {
          console.error('Error processing video:', error);
          return null;
        }
      });
      
      const chunkResults = await Promise.all(chunkPromises);
      results.push(...chunkResults.filter(Boolean));
    }
    return results;
  }

  downloadBtn?.addEventListener('click', async () => {
    if (oneImageBtn?.classList.contains('selected')) {
      downloadVideo();
    } else if (manyImagesBtn?.classList.contains('selected')) {
      const selectedItems = document.querySelectorAll('.gallery-item-wrapper.selected');
      if (selectedItems.length === 0) {
        alert('Пожалуйста, выберите хотя бы одно изображение');
        return;
      }

      if (!window.templates || !Array.isArray(window.templates) || window.templates.length === 0) {
        console.error('Templates not loaded:', window.templates);
        alert('Ошибка: шаблоны не загружены. Пожалуйста, обновите страницу.');
        return;
      }

      try {
        const processedFiles = await processVideosInParallel(Array.from(selectedItems));

        if (processedFiles.length === 0) {
          throw new Error('No files were processed successfully');
        }

        // Скачиваем каждое видео отдельно
        processedFiles.forEach(({ filename, videoBlob }) => {
          const link = document.createElement('a');
          link.download = filename;
          link.href = URL.createObjectURL(videoBlob);
          link.click();
          
          // Освобождаем память
          setTimeout(() => {
            URL.revokeObjectURL(link.href);
          }, 100);
        });

        // Логируем скачивание
        const geo = geoSelect && geoSelect.value ? geoSelect.value.trim().toUpperCase() : 'GEO';
        const val = currencySelect && currencySelect.value ? currencySelect.value.trim().toUpperCase() : 'VAL';
        const promo = textInput && textInput.value ? textInput.value.trim().toUpperCase() : 'PROMO';
        const localization = `${geo}_${val}`;
        logBannerDownload(localization, selectedItems.length, promo);
      } catch (error) {
        console.error('Error creating zip:', error);
        alert('Произошла ошибка при создании архива. Пожалуйста, попробуйте еще раз.');
      }
    }
  });
  
  async function loadFreshData() {
    try {
      console.log('Loading data from:', window.location.href);
      const response = await fetch(window.location.href, {
        headers: {
          'X-Requested-With': 'XMLHttpRequest'
        }
      });
      if (!response.ok) {
        throw new Error('Network response was not ok');
      }
      const data = await response.json();
      console.log('Received data:', data);
      return data;
    } catch (error) {
      console.error('Error loading data:', error);
      return null;
    }
  }

  function updateSelectOptions(select, options, defaultText) {
    select.innerHTML = '';
    options.forEach(option => {
      if (option) {
        const optionElement = document.createElement('option');
        optionElement.value = option;
        optionElement.textContent = option;
        select.appendChild(optionElement);
      }
    });
    // Выбираем первый элемент по умолчанию, если есть
    if (options.length > 0) {
      select.value = options[0];
    } else {
      select.value = '';
    }
  }

  function fillGeoAndCurrencyDropdowns() {
    // Фильтруем гео по выбранному направлению, если выбрано и не "all"
    let filteredTemplates = window.templates;
    if (directionSelect && directionSelect.value && directionSelect.value !== 'all') {
      filteredTemplates = window.templates.filter(t => t.direction === directionSelect.value);
    }
    // Собираем уникальные значения гео из отфильтрованных шаблонов
    const geos = Array.from(new Set(filteredTemplates.map(t => t.geo).filter(Boolean)));
    geos.sort((a, b) => a.localeCompare(b, 'ru'));
    updateSelectOptions(geoSelect, geos, 'Выберите гео');
    // При первом заполнении валюты — все, но после выбора гео — только подходящие
    updateCurrencyDropdownForGeo();
  }

  function updateCurrencyDropdownForGeo() {
    const selectedGeo = geoSelect.value;
    let currencies = [];
    if (selectedGeo) {
      // Только валюты, которые есть для выбранного гео
      currencies = Array.from(new Set(window.templates.filter(t => t.geo === selectedGeo).map(t => t.currency).filter(Boolean)));
    } else {
      // Если гео не выбрано — все валюты
      currencies = Array.from(new Set(window.templates.map(t => t.currency).filter(Boolean)));
    }
    updateSelectOptions(currencySelect, currencies, 'Выберите валюту');
    // Если для выбранного гео только одна валюта — выбрать её автоматически
    if (currencies.length === 1) {
      currencySelect.value = currencies[0];
    }
  }

  document.addEventListener('DOMContentLoaded', function() {
    const geoSelect = document.getElementById('geoSelect');
    const currencySelect = document.getElementById('currencySelect');
    
    if (!geoSelect || !currencySelect) {
      return;
    }

    if (oneImageBtn) {
      oneImageBtn.style.pointerEvents = 'none';
      oneImageBtn.style.opacity = '0.5';
    }

    loadFreshData().then(data => {
      if (data) {
        window.templates = data.templates;

        fillGeoAndCurrencyDropdowns();
        selectDisplayMode('many');
      }
    });

    let isUpdating = false;

    geoSelect.addEventListener('change', function() {
      if (!isUpdating) {
        if (oneImageBtn && oneImageBtn.classList.contains('selected')) {
          selectDisplayMode('many');
        }
        updateCurrencyDropdownForGeo();
        loadGalleryImages();
      }
    });

    currencySelect.addEventListener('change', function() {
      if (!isUpdating) {
        if (oneImageBtn && oneImageBtn.classList.contains('selected')) {
          selectDisplayMode('many');
        }
        loadGalleryImages();
      }
    });

    geoSelect.addEventListener('focus', async function() {
      // убрано обновление данных при фокусе
    });

    currencySelect.addEventListener('focus', async function() {
      // убрано обновление данных при фокусе
    });

    if (directionSelect) {
      directionSelect.addEventListener('change', function() {
        fillGeoAndCurrencyDropdowns();
        loadGalleryImages();
      });
    }

    const langBtn = document.getElementById('langSwitchBtn');
    if (langBtn) {
      langBtn.addEventListener('click', toggleLanguage);
      // Установить язык при загрузке
      setLanguage(localStorage.getItem('lang') || 'RU');
    }

    // Добавляем вариант "все" в дропдаун направления
    if (directionSelect) {
      let hasAllOption = Array.from(directionSelect.options).some(opt => opt.value === 'all');
      if (!hasAllOption) {
        const allOption = document.createElement('option');
        allOption.value = 'all';
        allOption.textContent = 'Все';
        directionSelect.insertBefore(allOption, directionSelect.firstChild);
        directionSelect.value = 'all';
      }
    }
  });

  function drawOneVideo(template) {
    // Очищаем canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Показываем превью как фон
    if (template.preview_url) {
      canvas.style.backgroundImage = `url(${template.preview_url})`;
      canvas.style.backgroundSize = 'contain';
      canvas.style.backgroundPosition = 'center';
      canvas.style.backgroundRepeat = 'no-repeat';
    }
    
    // Рисуем рамку для текста
    const rect = {
      x: template.position_x || 0,
      y: template.position_y || 0,
      width: 450,
      height: 100,
      fill: 'rgba(255,0,0,0.1)' // Полупрозрачная рамка для видимости области текста
    };
    
    let angle = parseFloat(template.skew_angle) || 0;
    const radians = angle * Math.PI / 180;
    const skewValue = Math.tan(radians);
    const centerX = rect.x;
    const centerY = rect.y;
    
    // Рисуем прямоугольник области текста
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.transform(1, 0, skewValue, 1, 0, 0);
    ctx.rotate(-radians);
    ctx.fillStyle = rect.fill;
    ctx.fillRect(-rect.width/2, -rect.height/2, rect.width, rect.height);
    ctx.restore();

    // Рисуем текст промокода
    const txt = textInput && textInput.value ? textInput.value.trim().toUpperCase() : '';
    if (txt) {
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.transform(1, 0, skewValue, 1, 0, 0);
      ctx.rotate(-radians);
      
      let textColor = template.text_color || '#000000';
      if (textColor && !textColor.startsWith('#')) textColor = '#' + textColor;
      
      let fontSize = template.text_size ? parseInt(template.text_size, 10) : 45;
      if (txt.length > 6) fontSize = fontSize - 2 * (txt.length - 6);
      if (fontSize < 10) fontSize = 10;
      
      ctx.font = `900 italic ${fontSize}px Inter`;
      ctx.fillStyle = textColor;
      ctx.textAlign = template.text_alignment || 'center';
      ctx.textBaseline = 'middle';
      
      let textX;
      if (ctx.textAlign === 'left') {
        textX = -rect.width/2;
      } else if (ctx.textAlign === 'right') {
        textX = rect.width/2;
      } else {
        textX = 0;
      }
      
      ctx.fillText(txt, textX, 0);
      ctx.restore();
    }
  }

  function drawOverlay(template) {
    // рисуем только рамку и текст поверх текущего фона/кадра
    const rect = {
      x: template.position_x || 0,
      y: template.position_y || 0,
      width: 450,
      height: 100,
      fill: 'rgba(255,0,0,0.1)'
    };
    const angle = parseFloat(template.skew_angle) || 0;
    const radians = angle * Math.PI / 180;
    const skewValue = Math.tan(radians);
    const centerX = rect.x;
    const centerY = rect.y;
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.transform(1, 0, skewValue, 1, 0, 0);
    ctx.rotate(-radians);
    ctx.fillStyle = rect.fill;
    ctx.fillRect(-rect.width/2, -rect.height/2, rect.width, rect.height);
    ctx.restore();

    const txt = textInput && textInput.value ? textInput.value.trim().toUpperCase() : '';
    if (!txt) return;
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.transform(1, 0, skewValue, 1, 0, 0);
    ctx.rotate(-radians);
    let textColor = template.text_color || '#000000';
    if (textColor && !textColor.startsWith('#')) textColor = '#' + textColor;
    let fontSize = template.text_size ? parseInt(template.text_size, 10) : 45;
    if (txt.length > 6) fontSize = fontSize - 2 * (txt.length - 6);
    if (fontSize < 10) fontSize = 10;
    ctx.font = `900 italic ${fontSize}px Inter`;
    ctx.fillStyle = textColor;
    ctx.textAlign = template.text_alignment || 'center';
    ctx.textBaseline = 'middle';
    let textX;
    if (ctx.textAlign === 'left') {
      textX = -rect.width/2;
    } else if (ctx.textAlign === 'right') {
      textX = rect.width/2;
    } else {
      textX = 0;
    }
    ctx.fillText(txt, textX, 0);
    ctx.restore();
  }

  function getContainDrawParams(mediaWidth, mediaHeight, canvasWidth, canvasHeight) {
    const mediaAspect = mediaWidth / mediaHeight;
    const canvasAspect = canvasWidth / canvasHeight;
    let drawWidth, drawHeight;
    if (mediaAspect > canvasAspect) {
      drawWidth = canvasWidth;
      drawHeight = canvasWidth / mediaAspect;
    } else {
      drawHeight = canvasHeight;
      drawWidth = canvasHeight * mediaAspect;
    }
    const dx = (canvasWidth - drawWidth) / 2;
    const dy = (canvasHeight - drawHeight) / 2;
    return { dx, dy, drawWidth, drawHeight };
  }

  function renderFrame() {
    if (!previewVideo || !currentTemplate) return;
    if (!isRendering) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (previewVideo.readyState >= 2) {
      const { dx, dy, drawWidth, drawHeight } = getContainDrawParams(previewVideo.videoWidth || 1000, previewVideo.videoHeight || 1000, canvas.width, canvas.height);
      canvas.style.backgroundImage = '';
      try {
        ctx.drawImage(previewVideo, dx, dy, drawWidth, drawHeight);
      } catch (e) {
        // ignore draw issues
      }
    }
    drawOverlay(currentTemplate);
    rafId = requestAnimationFrame(renderFrame);
  }

  function startRendering() {
    if (isRendering) return;
    isRendering = true;
    rafId = requestAnimationFrame(renderFrame);
  }

  function stopRendering() {
    isRendering = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  function setPlayButtonLabel(isPlaying) {
    const img = playPauseBtn?.querySelector('img');
    if (!img) return;
    // Меняем иконку в зависимости от состояния
    img.src = isPlaying ? 'assets/images/pause.svg' : 'assets/images/play_arrow.svg';
    img.alt = isPlaying ? 'Pause' : 'Play';
  }

  function prepareVideo(template) {
    stopRendering();
    if (!previewVideo || !template || !template.video_url) {
      if (playPauseBtn) playPauseBtn.style.display = 'none';
      return;
    }
    try { previewVideo.pause(); } catch(e) {}
    previewVideo.src = template.video_url;
    previewVideo.currentTime = 0;
    if (playPauseBtn) playPauseBtn.style.display = 'block';
    setPlayButtonLabel(false);
  }

  [textInput, sizeInput, skewAngleInput].forEach(el => {
    if (el) {
      el.addEventListener('input', () => {
        if (oneImageBtn && oneImageBtn.classList.contains('selected') && currentTemplate) {
          if (isRendering) {
            // при проигрывании — просто перерисуем следующий кадр с новым текстом
            // overlay обновится в рендер-цикле
          } else {
            drawOneVideo(currentTemplate);
          }
        }
      });
    }
  });

  if (playPauseBtn) {
    playPauseBtn.addEventListener('click', async () => {
      if (!currentTemplate || !previewVideo) return;
      if (!currentTemplate.video_url) return;
      if (previewVideo.paused || previewVideo.ended) {
        // начать проигрывание
        canvas.style.backgroundImage = '';
        try {
          await previewVideo.play();
          startRendering();
          setPlayButtonLabel(true);
        } catch (e) {
          console.error('Cannot play video:', e);
        }
      } else {
        // пауза
        try { previewVideo.pause(); } catch(e) {}
        stopRendering();
        drawOneVideo(currentTemplate);
        setPlayButtonLabel(false);
      }
    });

    // При завершении видео — вернуть кнопку в состояние Play
    if (previewVideo) {
      previewVideo.addEventListener('ended', () => {
        stopRendering();
        setPlayButtonLabel(false);
        drawOneVideo(currentTemplate);
      });
    }
  }

  const translations = {
    RU: {
      geo: 'Гео',
      currency: 'Валюта',
      choose_direction: 'Выбери направление',
      sport: 'Спорт',
      casino: 'Казино',
      universal: 'Универсальный',
      enter_promocode: 'Введи промокод',
      display_mode: 'Режим отображения',
      download: 'Создать видео',
      select_all: 'Выбрать всё',
      all: 'Все',
      play: 'Плей',
      pause: 'Пауза',
    },
    ENG: {
      geo: 'Geo',
      currency: 'Currency',
      choose_direction: 'Choose direction',
      sport: 'Sport',
      casino: 'Casino',
      universal: 'Universal',
      enter_promocode: 'Enter promocode',
      display_mode: 'Display mode',
      download: 'Create Video',
      select_all: 'Select All',
      all: 'All',
      play: 'Play',
      pause: 'Pause',
    }
  };

  function setLanguage(lang) {
    localStorage.setItem('lang', lang);
    document.getElementById('langSwitchBtn').textContent = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      el.textContent = translations[lang][key] || '';
    });
  }

  function toggleLanguage() {
    const current = localStorage.getItem('lang') || 'RU';
    const next = current === 'RU' ? 'ENG' : 'RU';
    setLanguage(next);
  }
})();

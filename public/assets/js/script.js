import '../css/index.css'
/*
  Как сделать, чтобы при первом заходе на сайт отображались только нужные картинки (по выбранным значениям в дропдаунах), а не все сразу:

  1. После загрузки страницы с сервера в window.templates уже есть вся мета-информация о картинках (но не сами картинки!).
     Пример:
       <script>
         window.templates = [...]; // массив объектов с geo, currency, direction, image_url и т.д.
         window.allGeos = [...];   // все возможные гео
         window.allCurrencies = [...]; // все возможные валюты
       </script>

  2. На клиенте (в JS):
     - Сначала заполняем дропдауны "Гео", "Валюта", "Направление" из window.allGeos, window.allCurrencies и уникальных direction из window.templates.
     - После этого вручную выставляем значения в селектах (например, первые в списке):
         geoSelect.value = window.allGeos[0];
         currencySelect.value = window.allCurrencies[0];
         directionSelect.value = 'all';
     - Только после этого вызываем функцию рендера галереи (например, onFiltersChange()), которая:
         - Фильтрует window.templates по выбранным значениям geo, currency, direction.
         - Вставляет в DOM только те <img>, которые соответствуют фильтру.
         - Для <img> используем прямой src = t.image_url (без прокси).

  3. Важно!
     - Не вызывать рендер галереи (и не вставлять картинки) до того, как выставлены значения в селектах!
     - Не делать selectDisplayMode('many') или onFiltersChange() до инициализации фильтров.
     - Если вызвать рендер до заполнения селектов, фильтр будет пустой и покажет все картинки.
    4. Итог:
     - При первом заходе на сайт пользователь видит только картинки, соответствующие первым значениям в дропдаунах.
     - Остальные картинки не загружаются и не отображаются, пока пользователь не выберет другие значения.
     - Нет лишней нагрузки на браузер и сеть.

  Пример правильной последовательности (JS):

    fillSelect(geoSelect, window.allGeos);
    fillSelect(currencySelect, window.allCurrencies);
    fillSelect(directionSelect, ['all', ...directions]);
    geoSelect.value = window.allGeos[0];
    currencySelect.value = window.allCurrencies[0];
    directionSelect.value = 'all';
    onFiltersChange(); // только теперь!

  // onFiltersChange фильтрует window.templates по выбранным значениям и вставляет только нужные картинки
*/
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
      
      const img = document.createElement('img');
      img.crossOrigin = 'anonymous';
      img.src = `https://d2hb29uzvgvt11.cloudfront.net/${template.image_url.slice(-24)}`;
      img.alt = template.template_name || 'Template Image';
      img.setAttribute('data-template-id', template.id);
      img.setAttribute('data-image-id', template.image_id);
      
      img.addEventListener('click', function(e) {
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
          drawOneImage(currentTemplate);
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
      
      wrapper.appendChild(img);
      galleryContainer.appendChild(wrapper);
    });
    updateDownloadButtonState();
  }

  oneImageBtn?.addEventListener('click', () => selectDisplayMode('one'));
  manyImagesBtn?.addEventListener('click', () => selectDisplayMode('many'));

  function downloadImage() {
    if (!canvas || !currentTemplate) return;
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = 1000;
    tempCanvas.height = 1000;
    const tempCtx = tempCanvas.getContext('2d');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function() {
      // Ресайзим картинку на 1000x1000
      tempCtx.clearRect(0, 0, 1000, 1000);
      tempCtx.drawImage(img, 0, 0, 1000, 1000);
      // RECT параметры
      const rect = {
        x: currentTemplate.position_x || 0,
        y: currentTemplate.position_y || 0,
        width: 450,
        height: 100,
        fill: 'rgba(255,0,0,0.0)'
      };
      let angle = currentTemplate.skew_angle ? parseFloat(currentTemplate.skew_angle) : 0;
      const radians = angle * Math.PI / 180;
      const skewValue = Math.tan(radians);
      const centerX = rect.x;
      const centerY = rect.y;
      // Рисуем прямоугольник
      tempCtx.save();
      tempCtx.translate(centerX, centerY);
      tempCtx.transform(1, 0, skewValue, 1, 0, 0);
      tempCtx.rotate(-radians);
      tempCtx.fillStyle = rect.fill;
      tempCtx.fillRect(-rect.width/2, -rect.height/2, rect.width, rect.height);
      tempCtx.restore();
      // Текст
      const txt = textInput && textInput.value ? textInput.value.trim().toUpperCase() : '';
      if (txt) {
        tempCtx.save();
        tempCtx.translate(centerX, centerY);
        tempCtx.transform(1, 0, skewValue, 1, 0, 0);
        tempCtx.rotate(-radians);
        let textColor = currentTemplate.text_color || '#000000';
        if (textColor && !textColor.startsWith('#')) textColor = '#' + textColor;
        // Приоритет: значение из sizeInput, иначе из currentTemplate, иначе 45
        let fontSize = 45;
        if (sizeInput && sizeInput.value) {
          fontSize = parseInt(sizeInput.value, 10) || fontSize;
        } else if (currentTemplate.text_size) {
          fontSize = parseInt(currentTemplate.text_size, 10) || fontSize;
        }
        // Уменьшаем размер шрифта после 6 символа
        if (txt.length > 6) fontSize = fontSize - 2 * (txt.length - 6);
        if (fontSize < 10) fontSize = 10;
        tempCtx.font = `900 italic ${fontSize}px Inter`;
        tempCtx.fillStyle = textColor;
        tempCtx.textAlign = currentTemplate.text_alignment || 'center';
        tempCtx.textBaseline = 'middle';
        let textX;
        if (tempCtx.textAlign === 'left') {
          textX = -rect.width/2;
        } else if (tempCtx.textAlign === 'right') {
          textX = rect.width/2;
        } else {
          textX = 0;
        }
        tempCtx.fillText(txt, textX, 0);
        tempCtx.restore();
      }
      // Скачивание
      const geo = geoSelect && geoSelect.value ? geoSelect.value.trim().toUpperCase() : 'GEO';
      const cur = currencySelect && currencySelect.value ? currencySelect.value.trim().toUpperCase() : 'CUR';
      const dir = directionSelect && directionSelect.value ? directionSelect.value.trim().toUpperCase() : 'DIR';
      const filename = `${txt}_${geo}_${cur}_${dir}.png`;
      const link = document.createElement('a');
      link.download = filename;
      link.href = tempCanvas.toDataURL('image/png');
      link.click();
    };
    img.src = `https://d2hb29uzvgvt11.cloudfront.net/${currentTemplate.image_url.slice(-24)}`;
  }

  async function processInParallel(items, concurrencyLimit = 3) {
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
          // Ресайзим картинку на 1000x1000
          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = 1000;
          tempCanvas.height = 1000;
          const tempCtx = tempCanvas.getContext('2d');
          const img = new Image();
          img.crossOrigin = 'anonymous';
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = (e) => reject(new Error(`Image load error: ${e.message}`));
            img.src = `https://d2hb29uzvgvt11.cloudfront.net/${template.image_url.slice(-24)}`;
          });
          tempCtx.clearRect(0, 0, 1000, 1000);
          tempCtx.drawImage(img, 0, 0, 1000, 1000);
          // RECT параметры
          const rect = {
            x: template.position_x || 0,
            y: template.position_y || 0,
            width: 450,
            height: 100,
            fill: 'rgba(255,0,0,0.0)'
          };
          let angle = template.skew_angle ? parseFloat(template.skew_angle) : 0;
          const radians = angle * Math.PI / 180;
          const skewValue = Math.tan(radians);
          const centerX = rect.x;
          const centerY = rect.y;
          // Рисуем прямоугольник
          tempCtx.save();
          tempCtx.translate(centerX, centerY);
          tempCtx.transform(1, 0, skewValue, 1, 0, 0);
          tempCtx.rotate(-radians);
          tempCtx.fillStyle = rect.fill;
          tempCtx.fillRect(-rect.width/2, -rect.height/2, rect.width, rect.height);
          tempCtx.restore();
          // Текст
          const txt = textInput && textInput.value ? textInput.value.trim().toUpperCase() : '';
          if (txt) {
            tempCtx.save();
            tempCtx.translate(centerX, centerY);
            tempCtx.transform(1, 0, skewValue, 1, 0, 0);
            tempCtx.rotate(-radians);
            let textColor = template.text_color || '#000000';
            if (textColor && !textColor.startsWith('#')) textColor = '#' + textColor;
            // Размер шрифта по базе или спец. правилу
            let fontSize = template.text_size ? parseInt(template.text_size, 10) : 46;
            if (txt.length > 6) fontSize = fontSize - 2 * (txt.length - 6);
            if (fontSize < 10) fontSize = 10; // минимальный размер
            tempCtx.font = `900 italic ${fontSize}px Inter`;
            tempCtx.fillStyle = textColor;
            tempCtx.textAlign = template.text_alignment || 'center';
            tempCtx.textBaseline = 'middle';
            let textX;
            if (tempCtx.textAlign === 'left') {
              textX = -rect.width/2;
            } else if (tempCtx.textAlign === 'right') {
              textX = rect.width/2;
            } else {
              textX = 0;
            }
            tempCtx.fillText(txt, textX, 0);
            tempCtx.restore();
          }
          const canvasBlob = await new Promise(resolve => tempCanvas.toBlob(resolve, 'image/png'));
          if (!canvasBlob) {
            throw new Error('Failed to create blob from canvas');
          }
          return {
            filename: `${txt}_${template.geo || 'GEO'}_${template.currency || 'CUR'}_${template.direction || 'DIR'}_${template.image_id}.png`,
            blob: canvasBlob
          };
        } catch (error) {
          console.error('Error processing image:', error);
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
      downloadImage();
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
        const zip = new JSZip();
        const processedFiles = await processInParallel(Array.from(selectedItems));

        if (processedFiles.length === 0) {
          throw new Error('No files were processed successfully');
        }

        processedFiles.forEach(({ filename, blob }) => {
          zip.file(filename, blob);
        });

        const content = await zip.generateAsync({ type: 'blob' });
        if (!content || content.size === 0) {
          throw new Error('Generated ZIP file is empty');
        }

        // Формируем уникальное имя архива с промокодом
        let promo = textInput && textInput.value ? textInput.value.trim().toUpperCase() : 'PROMO';
        if (!promo) promo = 'PROMO';
        const geo = geoSelect && geoSelect.value ? geoSelect.value.trim().toUpperCase() : 'GEO';
        const val = currencySelect && currencySelect.value ? currencySelect.value.trim().toUpperCase() : 'VAL';
        const napr = directionSelect && directionSelect.value ? directionSelect.value.trim().toUpperCase() : 'NAPRAVLENIE';
        const zipFilename = `${promo}_${geo}_${val}_${napr}.zip`;

        const link = document.createElement('a');
        link.href = URL.createObjectURL(content);
        link.download = zipFilename;
        link.click();
        URL.revokeObjectURL(link.href);
      } catch (error) {
        console.error('Error creating zip:', error);
        alert('Произошла ошибка при создании архива. Пожалуйста, попробуйте еще раз.');
      }
    }
  });
  
  async function loadFreshData() {
    try {
      const response = await fetch(window.location.href, {
        headers: {
          'X-Requested-With': 'XMLHttpRequest'
        }
      });
      if (!response.ok) {
        throw new Error('Network response was not ok');
      }
      const data = await response.json();
      return data;
    } catch (error) {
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

  function drawOneImage(template) {
    canvas.style.backgroundImage = `url(https://d2hb29uzvgvt11.cloudfront.net/${template.image_url.slice(-24)})`;
    canvas.style.backgroundSize = 'contain';
    canvas.style.backgroundPosition = 'center';
    canvas.style.backgroundRepeat = 'no-repeat';
    const bgSrc = canvas.style.backgroundImage.slice(4, -1).replace(/"/g, "");
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function() {
      // Ресайзим картинку на временный canvas 1000x1000
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = 1000;
      tempCanvas.height = 1000;
      const tempCtx = tempCanvas.getContext('2d');
      tempCtx.clearRect(0, 0, 1000, 1000);
      tempCtx.drawImage(img, 0, 0, 1000, 1000);
      // Теперь основной canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(tempCanvas, 0, 0, 1000, 1000);
      // scale всегда 1
      const scale = 1;
      const offsetX = 0;
      const offsetY = 0;
      // RECT параметры
      const rect = {
        x: template.position_x || 0,
        y: template.position_y || 0,
        width: 450,
        height: 100,
        fill: 'rgba(255,0,0,0.0)'
      };
      let angle = parseFloat(template.skew_angle) || 0;
      const radians = angle * Math.PI / 180;
      const skewValue = Math.tan(radians);
      const centerX = offsetX + rect.x * scale;
      const centerY = offsetY + rect.y * scale;
      // Рисуем прямоугольник
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.transform(1, 0, skewValue, 1, 0, 0);
      ctx.rotate(-radians);
      ctx.fillStyle = rect.fill;
      ctx.fillRect(-rect.width/2 * scale, -rect.height/2 * scale, rect.width * scale, rect.height * scale);
      ctx.restore();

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
          textX = -rect.width/2 * scale;
        } else if (ctx.textAlign === 'right') {
          textX = rect.width/2 * scale;
        } else {
          textX = 0;
        }
        ctx.fillText(txt, textX, 0);
        ctx.restore();
      }
    };
    img.src = bgSrc;
  }

  [textInput, sizeInput, skewAngleInput].forEach(el => {
    if (el) {
      el.addEventListener('input', () => {
        if (oneImageBtn && oneImageBtn.classList.contains('selected') && currentTemplate) {
          drawOneImage(currentTemplate);
        }
      });
    }
  });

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
      download: 'Скачать',
      select_all: 'Выбрать всё',
      all: 'Все',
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
      download: 'Download',
      select_all: 'Select All',
      all: 'All',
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
